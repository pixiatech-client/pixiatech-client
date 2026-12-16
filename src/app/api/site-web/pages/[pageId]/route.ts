import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/site-web/auth';
import {
  getCmsPage,
  saveCmsPage,
  deleteCmsPage,
  recordPageHistorySnapshot,
  buildHumanHistorySummary,
} from '@/lib/site-web/pages-store';
import { getFirebaseAdmin } from '@/lib/firebase-admin';
import type { CmsPageData } from '@/lib/site-web/cms-types';

// Désactive le cache Next.js : cette route lit des données Firestore
// qui peuvent changer à tout moment (modifications via l'éditeur).
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ pageId: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { pageId } = await context.params;
    const page = await getCmsPage(pageId);
    if (!page) {
      return NextResponse.json(
        { success: false, message: `Page '${pageId}' introuvable dans le CMS.` },
        { status: 404 }
      );
    }
    return NextResponse.json(
      { success: true, page },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: (err as Error).message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, context: RouteContext) {
  const auth = await requireAdmin(request);
  if (auth instanceof NextResponse) return auth;
  try {
    const { pageId } = await context.params;
    const body = (await request.json()) as Partial<CmsPageData>;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, message: 'Corps de requête invalide.' }, { status: 400 });
    }
    const existing = await getCmsPage(pageId);
    const saveMode = request.nextUrl.searchParams.get('mode') === 'auto' ? 'auto' : 'manual';
    const replaceVersionId = request.nextUrl.searchParams.get('replaceVersionId') || undefined;
    const pageToSave: CmsPageData = {
      id: pageId,
      name: body.name ?? existing?.name ?? pageId,
      slug: body.slug ?? existing?.slug ?? `/${pageId}`,
      updatedAt: body.updatedAt ?? new Date().toISOString(),
      sections: body.sections ?? existing?.sections ?? {},
    };
    const meta = body.meta ?? existing?.meta;
    if (meta) pageToSave.meta = meta;
    const sectionOrder = body.sectionOrder ?? existing?.sectionOrder;
    if (sectionOrder) pageToSave.sectionOrder = sectionOrder;

    if (existing) {
      const hasContentChange =
        JSON.stringify(existing.sections || {}) !== JSON.stringify(pageToSave.sections || {}) ||
        JSON.stringify(existing.sectionOrder || []) !== JSON.stringify(pageToSave.sectionOrder || []) ||
        JSON.stringify(existing.meta || {}) !== JSON.stringify(pageToSave.meta || {}) ||
        existing.name !== pageToSave.name;

      if (hasContentChange) {
        let authorLabel = 'Administrateur';
        if (auth.uid && auth.uid !== 'dev-admin-local') {
          try {
            const userRecord = await getFirebaseAdmin().adminAuth.getUser(auth.uid);
            authorLabel = userRecord.displayName || userRecord.email || 'Administrateur';
          } catch {
            authorLabel = 'Administrateur';
          }
        }
        const summary = buildHumanHistorySummary(existing, pageToSave);
        const snapRes = await recordPageHistorySnapshot(pageId, existing, {
          author: authorLabel,
          type: saveMode,
          summary,
          replaceVersionId,
        });
        if (snapRes.full) {
          return NextResponse.json(
            {
              success: false,
              code: 'HISTORY_FULL',
              message: '10 sauvegardes existent déjà pour cette page. Choisissez laquelle remplacer.',
              versions: snapRes.versions || [],
            },
            { status: 409 }
          );
        }
      }
    }

    const db = await saveCmsPage(pageId, pageToSave);
    const page = db.pages?.[pageId];

    // Synchronisation bidirectionnelle avec le magasin d'articles (siteWebArticles Firestore & JSON)
    if (pageId.startsWith('article__')) {
      const articleSlug = pageId.replace('article__', '');
      try {
        const { saveArticle } = await import('@/lib/site-web/articles-store');
        const headerSec = (pageToSave.sections?.article_header as Record<string, unknown>) || {};
        const coverSec = (pageToSave.sections?.article_cover as Record<string, unknown>) || {};
        const bodySec = (pageToSave.sections?.article_body as Record<string, unknown>) || {};

        const patch: Record<string, unknown> = {};
        if (typeof headerSec.title === 'string' && headerSec.title) {
          patch.title = headerSec.title;
          patch.titleFr = headerSec.title;
        }
        if (typeof headerSec.desc === 'string' && headerSec.desc) {
          patch.desc = headerSec.desc;
          patch.descFr = headerSec.desc;
        }
        if (typeof headerSec.category === 'string' && headerSec.category) {
          patch.category = headerSec.category;
        }
        if (typeof coverSec.cover_image === 'string' && coverSec.cover_image) {
          patch.img = coverSec.cover_image;
        }
        if (typeof bodySec.product_name === 'string' && bodySec.product_name) {
          patch.relatedProductName = bodySec.product_name;
        }
        if (Object.keys(patch).length > 0) {
          await saveArticle(articleSlug, patch);
        }
      } catch (syncErr) {
        console.warn(`[pageId route] sync to article-store error for ${articleSlug}:`, syncErr);
      }
    } else if (pageId === 'insights') {
      try {
        const { getArticles, saveArticle } = await import('@/lib/site-web/articles-store');
        const featSec = (pageToSave.sections?.insights_featured as Record<string, unknown>) || {};
        const gridSec = (pageToSave.sections?.insights_grid as Record<string, unknown>) || {};
        const allArticles = await getArticles();
        const featArticle = allArticles.find((a) => a.featured) || allArticles[0];

        if (featArticle && featSec) {
          const patch: Record<string, unknown> = {};
          if (typeof featSec.featured_title === 'string' && featSec.featured_title) {
            patch.title = featSec.featured_title;
            patch.titleFr = featSec.featured_title;
          }
          if (typeof featSec.featured_desc === 'string' && featSec.featured_desc) {
            patch.desc = featSec.featured_desc;
            patch.descFr = featSec.featured_desc;
          }
          if (typeof featSec.featured_image === 'string' && featSec.featured_image) {
            patch.img = featSec.featured_image;
          }
          if (Object.keys(patch).length > 0) {
            await saveArticle(featArticle.slug, patch);
          }
        }

        for (const a of allArticles) {
          const cardTitle = gridSec[`card_${a.slug}_title`];
          const cardImg = gridSec[`card_${a.slug}_image`];
          if (cardTitle || cardImg) {
            const cardPatch: Record<string, unknown> = {};
            if (typeof cardTitle === 'string' && cardTitle) {
              cardPatch.title = cardTitle;
              cardPatch.titleFr = cardTitle;
            }
            if (typeof cardImg === 'string' && cardImg) {
              cardPatch.img = cardImg;
            }
            await saveArticle(a.slug, cardPatch);
          }
        }
      } catch (syncErr) {
        console.warn('[pageId route] sync insights to article-store error:', syncErr);
      }
    }

    // ── Synchronisation inverse : photos modifiées sur une fiche produit (/web/product/[slug]) → products/[slug].media.photos ──
    if (pageId.startsWith('product__')) {
      try {
        const slug = pageId.slice('product__'.length);
        if (slug) {
          const { getFirebaseAdmin } = await import('@/lib/firebase-admin');
          const { adminDb } = getFirebaseAdmin();
          const prodRef = adminDb.collection('products').doc(slug);
          const prodSnap = await prodRef.get();
          if (prodSnap.exists) {
            const prodData = prodSnap.data() || {};
            const currentMedia = (prodData.media as Record<string, unknown> | undefined) || {};
            const photos = Array.isArray(currentMedia.photos)
              ? [...(currentMedia.photos as Array<Record<string, unknown>>)]
              : [];

            const extractFirstElementSrc = (sec: Record<string, unknown> | undefined, preferredKeys: string[]): string | null => {
              if (!sec) return null;
              const els = (sec._elements as Record<string, Record<string, unknown>> | undefined) || {};
              for (const k of preferredKeys) {
                const src = els[k]?.src;
                if (typeof src === 'string' && src.trim()) return src.trim();
              }
              for (const entry of Object.values(els)) {
                if (entry && typeof entry.src === 'string' && entry.src.trim()) {
                  return entry.src.trim();
                }
              }
              return null;
            };

            const overviewSec = pageToSave.sections?.overview as Record<string, unknown> | undefined;
            const designSec = pageToSave.sections?.design as Record<string, unknown> | undefined;
            const overviewSrc = extractFirstElementSrc(overviewSec, ['photo', 'overview_img', 'image']);
            const designSrc = extractFirstElementSrc(designSec, ['visual_0', 'photo', 'image']);

            let changed = false;
            if (overviewSrc && photos[0]?.url !== overviewSrc) {
              photos[0] = {
                ...(photos[0] || { name: 'Aperçu', path: '' }),
                url: overviewSrc,
                name: (photos[0]?.name as string) || 'Aperçu',
              };
              changed = true;
            }
            if (designSrc && photos[1]?.url !== designSrc) {
              while (photos.length < 1) {
                photos.push({ name: 'Aperçu', url: overviewSrc || '', path: '' });
              }
              photos[1] = {
                ...(photos[1] || { name: 'Conception', path: '' }),
                url: designSrc,
                name: (photos[1]?.name as string) || 'Conception',
              };
              changed = true;
            }

            if (changed) {
              await prodRef.set(
                {
                  media: { ...currentMedia, photos },
                  updatedAt: new Date().toISOString(),
                },
                { merge: true }
              );
            }

            // Synchronise aussi les photos de la section `features` (Applications / Points clés)
            const featuresSec = pageToSave.sections?.features as Record<string, unknown> | undefined;
            if (featuresSec) {
              const fEls = (featuresSec._elements as Record<string, Record<string, unknown>> | undefined) || {};
              const prodFeatures = (prodData.features as Record<string, unknown> | undefined) || {};
              const prodItems = Array.isArray(prodFeatures.items)
                ? [...(prodFeatures.items as Array<Record<string, unknown>>)]
                : [];
              let featuresChanged = false;
              prodItems.forEach((item, idx) => {
                const key = `feature_${idx}_image`;
                const newSrc =
                  (typeof fEls[key]?.src === 'string' && (fEls[key].src as string).trim()) ||
                  (typeof featuresSec[key] === 'string' && (featuresSec[key] as string).trim()) ||
                  '';
                if (newSrc && item && item.image !== newSrc) {
                  prodItems[idx] = { ...item, image: newSrc };
                  featuresChanged = true;
                }
              });
              if (featuresChanged) {
                await prodRef.set(
                  {
                    features: { ...prodFeatures, items: prodItems },
                    updatedAt: new Date().toISOString(),
                  },
                  { merge: true }
                );
              }
            }
          }
        }
      } catch (prodSyncErr) {
        console.warn('[pageId route] sync product page photos error:', prodSyncErr);
      }
    }

    return NextResponse.json({
      success: true,
      message: `Page '${pageId}' synchronisée avec succès dans le CMS Site Web.`,
      page,
    });
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: (err as Error).message }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const auth = await requireAdmin(request);
  if (auth instanceof NextResponse) return auth;
  try {
    const { pageId } = await context.params;
    await deleteCmsPage(pageId);
    return NextResponse.json({ success: true, message: `Page '${pageId}' supprimée du CMS.` });
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: (err as Error).message }, { status: 500 });
  }
}