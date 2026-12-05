
import type { Metadata } from 'next';
import { Inter, Orbitron } from 'next/font/google';
import Script from 'next/script';
import { cookies, headers } from 'next/headers';
import './globals.css';
import { LayoutProvider } from '@/components/layout-provider';
import { I18nProvider } from '@/lib/i18n';
import { getSettings, getActiveGlobalTheme } from '@/app/actions/public-actions';
import { resolveTheme, buildThemeCss } from '@/lib/theme-utils';
import { generateThemeCss } from '@/web/cms/theme-tokens';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
});

const orbitron = Orbitron({
  subsets: ['latin'],
  variable: '--font-orbitron',
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://pixiatech.com'),
  title: {
    default: 'PixiaTech | Estimation',
    template: '%s | PixiaTech',
  },
  description: 'Générez des estimations pour des écrans LED',
  openGraph: {
    title: 'PixiaTech | Estimation',
    description: 'Générez des estimations pour des écrans LED',
    type: 'website',
    siteName: 'PixiaTech',
  },
};

// Viewport séparé pour Next.js 14+ — empêche le navigateur de compenser
// lui-même le DPI Windows (notre CSS zoom gère ça proprement)
export const viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [cookieStore, headersList] = await Promise.all([cookies(), headers()]);
  const locale = cookieStore.get('admin-locale')?.value === 'en' ? 'en' : 'fr';
  const rawHost = headersList.get('x-forwarded-host') ?? headersList.get('host') ?? '';
  const hostname = rawHost.split(':')[0].toLowerCase().trim();
  const isWebHost =
    headersList.get('x-is-web-host') === '1' ||
    hostname === 'pixiatech.com' ||
    hostname === 'www.pixiatech.com';

  const [settings, activeThemeResult] = await Promise.all([getSettings(), getActiveGlobalTheme()]);
  const globalTheme = resolveTheme(activeThemeResult.themeId);
  const themeCss = buildThemeCss(globalTheme);
  const isDark = globalTheme.mode === 'dark';
  const boutiqueB2B = settings.estimationFlow?.boutiqueB2B ?? false;
  const boutiqueEnabled = settings.isBoutiqueEnabled !== false;
  const faviconHref = (settings.logoConfig?.favicon && !settings.logoConfig.favicon.endsWith('.ico'))
    ? settings.logoConfig.favicon
    : '/favicon.png';

  return (
    <html lang="en" data-scroll-behavior="smooth" className={`scroll-smooth${isDark ? ' dark' : ''}`} suppressHydrationWarning>
      <head>
        {/* Favicon : source de vérité unique — favicon admin (logoConfig.favicon) sinon fichier statique */}
        <link rel="icon" href={faviconHref} sizes="any" />
        <link rel="apple-touch-icon" href="/favicon.ico" />
        <style dangerouslySetInnerHTML={{ __html: themeCss }} />
        {activeThemeResult.accentColor && (
          <style
            id="pixiatech-global-accent-style"
            dangerouslySetInnerHTML={{ __html: generateThemeCss(activeThemeResult.accentColor) }}
          />
        )}
      </head>
      <body className={`${inter.variable} ${orbitron.variable} font-body antialiased min-h-[100dvh] bg-[#F5F5F5]${isDark ? ' dark-theme' : ' light-theme'}`} suppressHydrationWarning>
        <div className="flare cyan" aria-hidden="true" />
        <div className="flare magenta" aria-hidden="true" />
        <div className="directional-flare" aria-hidden="true" suppressHydrationWarning />
        <I18nProvider initialLocale={locale}>
          <LayoutProvider
            initialBoutiqueB2B={boutiqueB2B}
            initialBoutiqueEnabled={boutiqueEnabled}
            initialThemeName={globalTheme.name}
            isWebHost={isWebHost}
          >
            {children}
          </LayoutProvider>
        </I18nProvider>
        <Script id="directional-flare" strategy="afterInteractive"
          dangerouslySetInnerHTML={{
            __html: `
              window.addEventListener("mousemove", (e) => {
                const directionalFlare = document.querySelector(".directional-flare");
                if (!directionalFlare) return;
                const { clientX, clientY } = e;
                directionalFlare.style.opacity = "1";
                directionalFlare.style.transform = "translate(" +
                  (clientX - directionalFlare.offsetWidth / 2) + "px, " +
                  (clientY - directionalFlare.offsetHeight / 2) + "px)";
              });
            `,
          }}
        />
      </body>
    </html>
  );
}
