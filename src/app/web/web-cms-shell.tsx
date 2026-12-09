'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { CmsProvider, useCms } from '@/lib/site-web/cms-context';
import { ProductsProvider } from '@/lib/products/products-context';
import { WebCmsBridge } from '@/web/cms/WebCmsBridge';
import { ResponsivePreviewStage } from '@/web/cms/ResponsivePreviewStage';
import { isInsideCmsPreviewIframe, useCmsViewportMode } from '@/web/cms/responsive-mode';
import { buildPageCriticalCss } from '@/web/cms/page-critical-styles';

import type { CmsPageData, CmsBackendSettings } from '@/lib/site-web/cms-types';

function resolveSsrPageId(pathname: string | null, pages: Record<string, CmsPageData>, fallbackId: string): string {
  if (!pathname || pathname === '/web' || pathname === '/') return 'home';
  if (pathname === '/web/products') return 'products';
  if (pathname.startsWith('/web/products/')) {
    return `product__${pathname.slice('/web/products/'.length).replace(/\/+$/, '')}`;
  }
  if (pathname === '/web/contact') return 'contact';
  if (pathname === '/web/insights') return 'insights';
  if (pathname.startsWith('/web/insights/')) {
    return `article__${pathname.slice('/web/insights/'.length).replace(/\/+$/, '')}`;
  }
  const bySlug = Object.values(pages).find((p) => p?.slug === pathname);
  return bySlug?.id || fallbackId;
}

function WebCmsSsrCriticalStyles() {
  const pathname = usePathname();
  const { pages, currentPageId, currentLang, isEditing } = useCms();
  const activePageId = resolveSsrPageId(pathname, pages, currentPageId);

  const css = React.useMemo(() => {
    if (isEditing) return '';
    return buildPageCriticalCss(pages[activePageId], pages['home'], currentLang);
  }, [pages, activePageId, currentLang, isEditing]);

  if (!css) return null;
  return <style id="cms-ssr-critical" dangerouslySetInnerHTML={{ __html: css }} />;
}

function WebCmsContentGate({ children }: { children: React.ReactNode }) {
  const { isAdmin } = useCms();
  const [viewportMode] = useCmsViewportMode();
  const isIframe = isInsideCmsPreviewIframe();
  const hideParentContent = isAdmin && !isIframe && viewportMode !== 'desktop';

  return (
    <>
      <WebCmsSsrCriticalStyles />
      <ResponsivePreviewStage />
      {hideParentContent ? <div className="hidden" aria-hidden="true">{children}</div> : children}
    </>
  );
}

// Wrapper client : monte le provider CMS et l'interface d'édition pour l'univers /web.
// Le layout reste un server component ; les children RSC sont passés tels quels,
// donc le rendu public est strictement celui d'avant (rien d'ajouté pour un visiteur).
export function WebCmsShell({
  children,
  initialPages,
  initialSettings,
}: {
  children: React.ReactNode;
  initialPages?: Record<string, CmsPageData>;
  initialSettings?: CmsBackendSettings;
}) {
  return (
    <CmsProvider initialPages={initialPages} initialSettings={initialSettings}>
      {/* L'UI CMS est montée en dehors des pages : elle doit lire le même
          document produit que la fiche, sans dépendre du provider interne
          de chaque page. Les abonnements Firestore synchronisent les deux. */}
      <ProductsProvider>
        <WebCmsBridge />
      </ProductsProvider>
      <WebCmsContentGate>{children}</WebCmsContentGate>
    </CmsProvider>
  );
}
