import { PixiaHomePage } from '@/web/pixiatech/HomePage';
import { PixiaInsightsPage } from '@/web/pixiatech/InsightsPage';
import { PixiaInsightDetailPage } from '@/web/pixiatech/InsightDetailPage';
import { getInsightArticle } from '@/web/data/insights-articles-content';
import { getArticle, getArticles } from '@/lib/site-web/articles-store';
import { getPageContent, getContactInfo } from '@/lib/site-web/firestore';
import { WebPage } from '@/web/WebPage';
import { AllProductsPage } from '@/web/pixiatech/AllProductsPage';
import { MentionsLegalesPage } from '@/web/legal/MentionsLegalesPage';
import { PolitiqueConfidentialitePage } from '@/web/legal/PolitiqueConfidentialitePage';
import { GestionCookiesPage } from '@/web/legal/GestionCookiesPage';
import { PixiaContactPage } from '@/web/pixiatech/ContactPage';
import { resolvePublicProduct } from '@/lib/products/resolve-public-product';
import { connection } from 'next/server';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug?: string[] }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const locale = (await cookies()).get('admin-locale')?.value;
  const isEn = locale === 'en';
  if (slug?.[0] === 'contact') {
    return {
      title: 'Contactez-nous | PIXIATECH',
      description:
        "Contactez l'équipe PIXIATECH pour vos projets d'écrans LED, devis et solutions visuelles sur-mesure.",
    };
  }
  if (slug?.[0] === 'insights' || slug?.[0] === 'nos-conseils') {
    if (slug?.[1]) {
      const article = (await getArticle(slug[1])) || getInsightArticle(slug[1]);
      if (article) {
        const title = isEn ? article.title : article.titleFr ?? article.title;
        const description = isEn
          ? article.desc ?? article.title
          : article.descFr ?? article.titleFr ?? article.title;
        return {
          title: `${title} | PIXIATECH`,
          description,
          openGraph: {
            title,
            description,
            images: [article.img],
          },
        };
      }
    }
    return {
      title: isEn
        ? 'Insights & Technical Resources | PIXIATECH'
        : 'Insights & Ressources techniques | PIXIATECH',
      description: isEn
        ? 'Guides, comparative studies and technical analyses by the PixiaTech engineering team.'
        : "Guides, études comparatives et analyses techniques par l'équipe d'ingénierie PixiaTech.",
    };
  }
  return {};
}

export default async function WebSlugPage({
  params,
}: {
  params: Promise<{ slug?: string[] }>;
}) {
  const { slug } = await params;
  const first = slug?.[0];

  // Support des deux slugs : insights (ancien, rétrocompat) + nos-conseils (nouveau)
  if (first === 'insights' || first === 'nos-conseils') {
    if (slug?.[1]) {
      const article = (await getArticle(slug[1])) || getInsightArticle(slug[1]);
      if (!article) {
        notFound();
      }
      return <PixiaInsightDetailPage article={article} />;
    }
    // Articles amorcés côté serveur avec la même lecture que l'API : le premier
    // rendu SSR affiche déjà la liste persistée (aucune bascule après montage).
    const initialArticles = await getArticles().catch(() => undefined);
    return <PixiaInsightsPage initialArticles={initialArticles} />;
  }

  // Page Contact du site web : header PixiaTech + module contact en mode public.
  // Le contenu est lu côté serveur et fourni dès le premier rendu : sans cela,
  // ContactSections affichait DEFAULT_PAGE_CONTENT puis remplaçait le texte par
  // la valeur Firestore au montage (bascule « visuel » → valeur modifiée).
  if (first === 'contact') {
    await connection();
    const [contactContent, contactInfo] = await Promise.all([
      getPageContent(),
      getContactInfo().catch(() => undefined),
    ]);
    return <PixiaContactPage initialContent={contactContent} initialInfo={contactInfo} />;
  }

  if (first === 'pxt-fine') {
    // Cette branche, comme celle de /contact, lit Firestore à chaque requête.
    // `connection()` arrête le prerender ICI, et non pour tout le catch-all :
    // les autres pages /web/* gardent leur comportement de rendu précédent.
    // Sans produit, les sections restent masquées (aucune donnée inventée)
    // au lieu d'afficher une fiche vide qui laisserait croire à du contenu.
    await connection();
    const product = await resolvePublicProduct('pxt-fine');
    return <WebPage product={product ?? undefined} />;
  }

  if (first === 'products') {
    return <AllProductsPage />;
  }

  if (first === 'mentions-legales') {
    return <MentionsLegalesPage />;
  }

  if (first === 'politique-confidentialite') {
    return <PolitiqueConfidentialitePage />;
  }

  if (first === 'gestion-cookies') {
    return <GestionCookiesPage />;
  }

  // `/web` (ou `/` réécrit sur le domaine vitrine) reste la page d'accueil.
  // Un slug réellement inconnu doit afficher la page 404, pas l'accueil.
  if (!slug || slug.length === 0) {
    return <PixiaHomePage />;
  }

  notFound();
}