'use client';

import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { toast } from 'sonner';
import type { Product } from './types';

function sanitizeFileName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

async function waitForImagesToLoad(container: HTMLElement, timeoutMs = 8000): Promise<void> {
  const images = Array.from(container.querySelectorAll('img'));
  if (images.length === 0) return;

  const promises = images.map((img) => {
    if (img.complete && img.naturalHeight > 0) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const timer = setTimeout(() => resolve(), timeoutMs);
      img.addEventListener(
        'load',
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true }
      );
      img.addEventListener(
        'error',
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true }
      );
    });
  });

  await Promise.race([
    Promise.all(promises),
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

async function inlineCrossOriginImages(doc: Document): Promise<void> {
  const origin = window.location.origin;
  const imgs = Array.from(doc.querySelectorAll('img'));

  await Promise.all(
    imgs.map(async (img) => {
      const src = img.getAttribute('src') || img.currentSrc || '';
      if (!src || src.startsWith('data:') || src.startsWith('blob:') || src.startsWith('/')) {
        return;
      }
      try {
        const parsed = new URL(src, origin);
        if (parsed.origin === origin) return;

        const res = await fetch(parsed.href, { mode: 'cors', credentials: 'omit' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('FileReader error'));
          reader.readAsDataURL(blob);
        });
        if (dataUrl) {
          img.setAttribute('src', dataUrl);
          img.removeAttribute('srcset');
        }
      } catch {
        // Si le CORS bloque la lecture pixels, masquer l'attribut crossOrigin pour éviter
        // que html2canvas ne plante tout le canvas, ou remplacer par un fond neutre.
        img.style.visibility = 'hidden';
      }
    })
  );
}

function replaceVideosWithCaptures(doc: Document): void {
  const videos = Array.from(doc.querySelectorAll('video'));
  for (const video of videos) {
    const rect = video.getBoundingClientRect();
    const w = Math.max(Math.round(rect.width), video.clientWidth || 320);
    const h = Math.max(Math.round(rect.height), video.clientHeight || 180);

    let capturedDataUrl = '';
    try {
      if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        const c = doc.createElement('canvas');
        c.width = video.videoWidth;
        c.height = video.videoHeight;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, c.width, c.height);
          capturedDataUrl = c.toDataURL('image/jpeg', 0.9);
        }
      }
    } catch {
      capturedDataUrl = '';
    }

    const replacement = capturedDataUrl || video.poster
      ? doc.createElement('img')
      : doc.createElement('div');

    if (replacement instanceof HTMLImageElement) {
      replacement.src = capturedDataUrl || video.poster;
      replacement.alt = '';
      replacement.style.objectFit = getComputedStyle(video).objectFit || 'cover';
    } else {
      replacement.style.backgroundColor = '#080808';
    }

    const cs = getComputedStyle(video);
    replacement.className = video.className;
    replacement.style.cssText = video.style.cssText;
    if (!replacement.style.width) replacement.style.width = `${w}px`;
    if (!replacement.style.height) replacement.style.height = `${h}px`;
    replacement.style.display = cs.display === 'none' ? 'none' : 'block';
    if (cs.position && cs.position !== 'static') replacement.style.position = cs.position;
    if (cs.inset && cs.inset !== 'auto') replacement.style.inset = cs.inset;
    if (cs.borderRadius) replacement.style.borderRadius = cs.borderRadius;

    video.parentNode?.replaceChild(replacement, video);
  }
}

function sanitizeUnsupportedCssColors(clonedDoc: Document): void {
  const probeCanvas = clonedDoc.createElement('canvas');
  probeCanvas.width = 1;
  probeCanvas.height = 1;
  const ctx = probeCanvas.getContext('2d');

  const toRgb = (expr: string): string => {
    if (!ctx) return '#080808';
    ctx.fillStyle = '#080808';
    ctx.fillStyle = expr;
    return ctx.fillStyle || '#080808';
  };

  const replaceColorFns = (cssText: string): string => {
    if (!/(oklch|oklab|lab|lch|color-mix)\s*\(/i.test(cssText)) return cssText;
    return cssText.replace(/(?:oklch|oklab|lab|lch|color-mix)\([^()]*(?:\([^()]*\)[^()]*)*\)/gi, (match) => {
      try {
        return toRgb(match);
      } catch {
        return '#080808';
      }
    });
  };

  for (const styleEl of Array.from(clonedDoc.querySelectorAll('style'))) {
    if (styleEl.textContent) {
      const next = replaceColorFns(styleEl.textContent);
      if (next !== styleEl.textContent) styleEl.textContent = next;
    }
  }

  for (const el of Array.from(clonedDoc.querySelectorAll<HTMLElement>('[style]'))) {
    const raw = el.getAttribute('style');
    if (raw) {
      const next = replaceColorFns(raw);
      if (next !== raw) el.setAttribute('style', next);
    }
  }
}

function hideNonPrintableChrome(doc: Document): void {
  const style = doc.createElement('style');
  style.id = 'pixia-pdf-print-hide';
  style.textContent = `
    [data-cms-ui],
    [data-cms-preview-banner],
    .cms-undo-redo-bar,
    #pixia-assistant-root,
    [aria-label*="cookie" i],
    [class*="CookieBanner" i] {
      display: none !important;
      visibility: hidden !important;
    }
    * {
      animation: none !important;
      transition: none !important;
    }
  `;
  doc.head.appendChild(style);

  // Neutraliser position:fixed / sticky de la barre de navigation lors des tranches multi-pages
  const nav = doc.querySelector<HTMLElement>('[data-cms-section="header"] nav, [data-cms-section="header"]');
  if (nav) {
    const cs = getComputedStyle(nav);
    if (cs.position === 'fixed' || cs.position === 'sticky') {
      nav.style.position = 'relative';
    }
  }
}

export interface PdfExportProgress {
  percent: number;
  step: string;
  page?: number;
  totalPages?: number;
  status: 'starting' | 'rendering' | 'compiling' | 'completed' | 'error';
}

export interface ExportProductPdfOptions {
  lang?: 'FR' | 'EN';
  companyName?: string;
  onProgress?: (progress: PdfExportProgress) => void;
}

/**
 * Exporte la véritable page produit (`/web/product/[slug]?preview=1`) telle
 * qu'affichée au visiteur (avec tous les styles CMS, images et sections) en PDF A4.
 */
export async function exportProductToPdf(
  product: Product,
  options: ExportProductPdfOptions = {}
): Promise<boolean> {
  const toastId = 'export-pdf-toast';
  const lang = options.lang || 'FR';
  const slug = (product.slug || '').trim();
  const cleanName = sanitizeFileName(product.name || slug || 'Produit');
  const fileName = `Fiche-Technique-${cleanName}.pdf`;

  const report = (progress: PdfExportProgress) => {
    try {
      options.onProgress?.(progress);
      toast.loading(
        lang === 'FR'
          ? `Génération PDF (${progress.percent}%) · ${progress.step}`
          : `Generating PDF (${progress.percent}%) · ${progress.step}`,
        { id: toastId }
      );
    } catch {}
  };

  if (!slug) {
    toast.error(lang === 'FR' ? 'Slug produit manquant pour l’export PDF.' : 'Missing product slug for PDF export.');
    return false;
  }

  report({
    percent: 5,
    step: lang === 'FR' ? 'Chargement de la page produit…' : 'Loading product page…',
    status: 'starting',
  });

  const VIEWPORT_W = 1440;
  const SLICE_H = Math.round(VIEWPORT_W * (297 / 210)); // 2037 px (ratio A4 exact)

  const iframe = document.createElement('iframe');
  iframe.id = 'pixiatech-pdf-capture-iframe';
  iframe.style.position = 'fixed';
  iframe.style.left = '-12000px';
  iframe.style.top = '0';
  iframe.style.width = `${VIEWPORT_W}px`;
  iframe.style.height = '900px';
  iframe.style.border = '0';
  iframe.style.opacity = '1';
  iframe.style.pointerEvents = 'none';
  iframe.style.zIndex = '-1000';

  const targetUrl = `/web/product/${encodeURIComponent(slug)}?preview=1`;

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Délai dépassé lors du chargement de la page produit.')), 25000);
      iframe.onload = () => {
        clearTimeout(timer);
        resolve();
      };
      iframe.onerror = () => {
        clearTimeout(timer);
        reject(new Error('Impossible de charger la page produit.'));
      };
      iframe.src = targetUrl;
      document.body.appendChild(iframe);
    });

    const doc = iframe.contentDocument;
    const win = iframe.contentWindow;
    if (!doc || !win) {
      throw new Error('Accès au document de la page produit refusé.');
    }

    report({
      percent: 15,
      step: lang === 'FR' ? 'Rendu des styles & polices…' : 'Rendering styles & fonts…',
      status: 'starting',
    });

    // Attendre l'hydratation React + useCmsElementStyles + polices
    await (doc.fonts?.ready ?? Promise.resolve());
    await new Promise((r) => setTimeout(r, 800));

    const captureRoot = (doc.getElementById('pixia-web') as HTMLElement | null) || doc.body;
    if (!captureRoot || !captureRoot.querySelector('section, #hero')) {
      throw new Error(`La page produit « ${slug} » est introuvable ou vide.`);
    }

    report({
      percent: 22,
      step: lang === 'FR' ? 'Préparation des images & vidéos…' : 'Preparing images & videos…',
      status: 'starting',
    });

    hideNonPrintableChrome(doc);
    replaceVideosWithCaptures(doc);
    await waitForImagesToLoad(captureRoot, 8000);
    await inlineCrossOriginImages(doc);
    await new Promise((r) => setTimeout(r, 200));

    const totalHeight = Math.max(captureRoot.scrollHeight, doc.documentElement.scrollHeight);
    iframe.style.height = `${totalHeight}px`;
    await new Promise((r) => setTimeout(r, 100));

    const totalPages = Math.max(1, Math.ceil(totalHeight / SLICE_H));
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });
    const pdfWidth = pdf.internal.pageSize.getWidth(); // 210 mm
    const pdfHeight = pdf.internal.pageSize.getHeight(); // 297 mm

    for (let i = 0; i < totalPages; i++) {
      const offsetY = i * SLICE_H;
      const sliceHeight = Math.min(SLICE_H, totalHeight - offsetY);
      const pageNum = i + 1;
      const currentPercent = Math.round(25 + (i / totalPages) * 65);

      report({
        percent: currentPercent,
        step: lang === 'FR' ? `Capture page ${pageNum}/${totalPages}…` : `Capturing page ${pageNum}/${totalPages}…`,
        page: pageNum,
        totalPages,
        status: 'rendering',
      });

      const canvas = await html2canvas(captureRoot, {
        scale: 1.5,
        useCORS: true,
        allowTaint: false,
        logging: false,
        backgroundColor: '#080808',
        x: 0,
        y: offsetY,
        width: VIEWPORT_W,
        height: sliceHeight,
        windowWidth: VIEWPORT_W,
        windowHeight: totalHeight,
        scrollX: 0,
        scrollY: 0,
        onclone: (clonedDoc) => {
          sanitizeUnsupportedCssColors(clonedDoc);
        },
      });

      const imgData = canvas.toDataURL('image/jpeg', 0.94);
      if (i > 0) {
        pdf.addPage('a4', 'portrait');
      }

      const renderedPdfH = (sliceHeight / SLICE_H) * pdfHeight;
      if (renderedPdfH < pdfHeight) {
        pdf.setFillColor(8, 8, 8);
        pdf.rect(0, 0, pdfWidth, pdfHeight, 'F');
      }
      pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, renderedPdfH, undefined, 'FAST');

      const donePercent = Math.round(25 + ((i + 1) / totalPages) * 65);
      report({
        percent: donePercent,
        step: lang === 'FR' ? `Page ${pageNum}/${totalPages} capturée` : `Page ${pageNum}/${totalPages} captured`,
        page: pageNum,
        totalPages,
        status: 'rendering',
      });
    }

    report({
      percent: 95,
      step: lang === 'FR' ? 'Assemblage & compression PDF…' : 'Compiling & compressing PDF…',
      status: 'compiling',
    });

    await new Promise((r) => setTimeout(r, 150));
    pdf.save(fileName);

    report({
      percent: 100,
      step: lang === 'FR' ? 'Fiche complète ! Téléchargement…' : 'Complete! Downloading…',
      status: 'completed',
    });

    toast.success(
      lang === 'FR'
        ? `Fiche technique « ${product.name || cleanName} » téléchargée avec succès !`
        : `Datasheet "${product.name || cleanName}" successfully downloaded!`,
      { id: toastId, duration: 4000 }
    );

    return true;
  } catch (error) {
    report({
      percent: 0,
      step: (error as Error).message,
      status: 'error',
    });
    console.error('Erreur lors de l’export PDF de la fiche technique :', error);
    toast.error(
      lang === 'FR'
        ? `Erreur lors de la génération du PDF : ${(error as Error).message}`
        : `Failed to generate PDF: ${(error as Error).message}`,
      { id: toastId, duration: 5000 }
    );
    return false;
  } finally {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }
}
