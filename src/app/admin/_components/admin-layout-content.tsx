'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { toast as sonnerToast } from 'sonner';
import { usePathname, useRouter } from 'next/navigation';
import {
  ListTodo,
  Package,
  Settings,
  Users,
  UserCog,
  LayoutGrid,
  User,
  History,
  Menu,
  Palette,
  AlertTriangle,
  MessageSquare,
  ChevronDown,
  LogOut,
  Globe,
  X,
  FileText,
  LayoutDashboard,
  Wand2,
  Truck,
  HardHat,
  FileType,
  Calculator,
  ShieldCheck,
  Zap,
  Mail,
  Store,
  CreditCard,
  MoreHorizontal,
  Info,
  Receipt,
  Maximize2,
  Minimize2,
  Moon,
  Sparkles,
  Sun,
  Check,
} from 'lucide-react';
import {
  ESTIMATION_NEW_LABEL,
  ESTIMATION_NEW_ROUTE,
} from '@/lib/estimation-new/config';
import Link from 'next/link';
import { logout, getSettings, saveSidebarConfig } from '@/app/admin/actions';
import { Button } from '@/components/ui/button';
import { AnimatedButton } from '@/components/ui/animated-button';
import { cn } from '@/lib/utils';
import { useUser, useFirestore, useAuth, useCollection, useMemoFirebase } from '@/firebase';
import { canAccessRoute } from '@/lib/permissions';
import { slideNavigate } from '@/lib/navigation-transition';
import type { Settings as AppSettings, UserProfile, UserRole } from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { useI18n } from '@/lib/i18n';
import { getAvatarUrl } from '@/lib/avatar';
import { getSiteAccessPath, openSiteAccess } from '@/lib/site-access';
import { collection, orderBy, query, doc, onSnapshot } from 'firebase/firestore';
import { Sidebar, type SidebarState, type SidebarTheme, type SettingsSection } from './dashboard-new/Sidebar';
import { UserRole as UserRoleEnum } from './dashboard-new/dashboard-new-types';
import { NotificationBell } from './NotificationBell';

import { SettingsContent } from '../settings/_components/settings-content';
import { motion, AnimatePresence } from 'framer-motion';
import { FloatingCalculator } from './FloatingCalculator';
import { ResetApplicationDialog } from './ResetApplicationDialog';
import { AboutApplicationDialog } from './AboutApplicationDialog';
import { VersionUpdateDialog } from '@/components/VersionUpdateDialog';
import { APP_VERSION } from '@/lib/build-info';
import { useRolePreview } from '@/contexts/RolePreviewContext';
import { RolePreviewSwitcher } from '@/components/admin/RolePreviewSwitcher';
import { isVersionNewer } from '@/lib/version';
import LiquidLoader from '@/components/LiquidLoader';
import { FullscreenToggle } from '@/components/ui/FullscreenToggle';

const mapRoleToUserRoleEnum = (role: string | undefined): UserRoleEnum => {
  switch (role) {
    case 'admin':
      return UserRoleEnum.ADMINISTRATEUR;
    case 'fournisseur':
      return UserRoleEnum.FOURNISSEUR;
    case 'transitaire':
      return UserRoleEnum.TRANSITAIRE;
    case 'commercial':
      return UserRoleEnum.COMMERCIAL;
    default:
      return UserRoleEnum.COMMERCIAL;
  }
};

const DEFAULT_LOGO_CONFIG = {
  text: 'BOT LUMI',
  letter: 'B',
  color: 'bg-blue-600',
  image: null as string | null,
  compactImage: null as string | null,
  displayMode: 'text_image' as 'text_image' | 'image_only',
  showRoleBadge: true,
  favicon: null as string | null,
};

const SidebarContentWrapper = ({ children, pageTitle, pageSubtitle, headerColor, userProfile, roles, logout, mainNavItems, secondaryNavItems, activeSettingsSection, onSettingsSectionChange, isSettingsPage, role, onOpenAccountDrawer, initialSettings }: { children: React.ReactNode, pageTitle: string, pageSubtitle: string, headerColor: string, userProfile: any, roles: any[], logout: any, mainNavItems: any[], secondaryNavItems: any[], activeSettingsSection?: SettingsSection, onSettingsSectionChange?: (section: SettingsSection) => void, isSettingsPage?: boolean, role?: UserRoleEnum, onOpenAccountDrawer?: () => void, initialSettings?: AppSettings | null }) => {
  const roleId = userProfile?.role as string;
  const roleData = roles?.find(r => r.id === roleId);
  const isBaseRole = ['admin', 'commercial', 'fournisseur', 'transitaire'].includes(roleId);
  const defaultColors: Record<string, string> = { admin: '#ef4444', commercial: '#f97316', fournisseur: '#22c55e', transitaire: '#0ea5e9' };
  const { t, locale, setLocale } = useI18n();
  const defaultNames: Record<string, string> = { admin: t('Administrateur'), commercial: t('Commercial'), fournisseur: t('Fournisseur'), transitaire: 'Transitaire' };
  const roleName = isBaseRole ? defaultNames[roleId] : (roleData?.name || t('Administrateur'));
  const roleColor = isBaseRole ? defaultColors[roleId] : (roleData?.color || (roleData?.roleTemplate === 'commercial' ? '#3b82b6' : '#8b5cf6'));
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false);
  const [settings, setSettings] = useState<any>(initialSettings);
  const firestore = useFirestore();
  useEffect(() => {
    console.log('isProfileOpen changed:', isProfileOpen);
  }, [isProfileOpen]);
  const pathname = usePathname();
  const router = useRouter();
  const isSiteWeb = pathname.startsWith('/admin/site-web');
  const isEstimationNewRoute = Boolean(pathname?.startsWith(ESTIMATION_NEW_ROUTE));
  const isLegacyQuoteRequestsRoute = Boolean(pathname?.startsWith('/admin/quote-requests'));
  const isShowreelRoute = Boolean(pathname?.startsWith('/admin/site-web/showreel'));
  const useObsidianShell = !isLegacyQuoteRequestsRoute && !isShowreelRoute;
  const [estimationNewTheme, setEstimationNewTheme] = useState<'dark' | 'light'>('dark');
  const [surfaceTheme, setSurfaceTheme] = useState<'amber' | 'mauve' | 'blue' | 'green'>('amber');
  const [surfaceMenuOpen, setSurfaceMenuOpen] = useState(false);

  const isValidSurface = (v: unknown): v is 'amber' | 'mauve' | 'blue' | 'green' =>
    v === 'amber' || v === 'mauve' || v === 'blue' || v === 'green';

  const applyGlobalTheme = useCallback((nextTheme: 'dark' | 'light') => {
    setEstimationNewTheme(nextTheme);
    try {
      window.localStorage.setItem('estimation-new-theme-v1', nextTheme);
      window.dispatchEvent(new CustomEvent('estimation-new-theme-change', { detail: { theme: nextTheme } }));
    } catch {}
  }, []);

  const applyGlobalSurface = useCallback((nextSurface: 'amber' | 'mauve' | 'blue' | 'green') => {
    setSurfaceTheme(nextSurface);
    try {
      window.localStorage.setItem('estimation-new-surface-v1', nextSurface);
      window.dispatchEvent(new CustomEvent('estimation-new-surface-change', { detail: { surface: nextSurface } }));
    } catch {}
  }, []);

  useEffect(() => {
    if (!useObsidianShell) return;
    try {
      const saved = window.localStorage.getItem('estimation-new-theme-v1');
      setEstimationNewTheme(saved === 'light' ? 'light' : 'dark');
      const savedSurface = window.localStorage.getItem('estimation-new-surface-v1');
      if (isValidSurface(savedSurface)) {
        setSurfaceTheme(savedSurface);
      }
    } catch {
      setEstimationNewTheme('dark');
    }
    const onThemeChange = (e: Event) => {
      const next = (e as CustomEvent<{ theme?: string }>)?.detail?.theme;
      if (next === 'light' || next === 'dark') {
        setEstimationNewTheme(next);
      }
    };
    const onSurfaceChange = (e: Event) => {
      const next = (e as CustomEvent<{ surface?: string }>)?.detail?.surface;
      if (isValidSurface(next)) {
        setSurfaceTheme(next);
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'estimation-new-theme-v1') {
        setEstimationNewTheme(e.newValue === 'light' ? 'light' : 'dark');
      }
      if (e.key === 'estimation-new-surface-v1' && isValidSurface(e.newValue)) {
        setSurfaceTheme(e.newValue);
      }
    };
    window.addEventListener('estimation-new-theme-change', onThemeChange);
    window.addEventListener('estimation-new-surface-change', onSurfaceChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('estimation-new-theme-change', onThemeChange);
      window.removeEventListener('estimation-new-surface-change', onSurfaceChange);
      window.removeEventListener('storage', onStorage);
    };
  }, [useObsidianShell]);

  const isEstimationNewDark = useObsidianShell && estimationNewTheme === 'dark';
  const isEstimationNewLight = useObsidianShell && estimationNewTheme === 'light';

  // Prefetch both module roots so switching is instant
  useEffect(() => {
    try { router.prefetch('/admin'); router.prefetch('/admin/site-web/analytics'); } catch {}
  }, [router]);

  // Resolve the View Transition only after the new page has actually mounted
  const pendingNavResolveRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (pendingNavResolveRef.current) {
      pendingNavResolveRef.current();
      pendingNavResolveRef.current = null;
    }
  }, [pathname]);

  const [sidebarState, setSidebarState] = useState<SidebarState>(() => {
    if (typeof window !== 'undefined') {
      if (window.innerWidth < 768) return 'hidden';
      if (window.innerWidth < 1024) return 'compact';
      const saved = localStorage.getItem('sidebar-state');
      // Never restore 'hidden' from localStorage - hidden is a temporary state
      if (saved === 'expanded' || saved === 'compact') return saved;
    }
    return 'expanded';
  });

  // Responsive sidebar effect
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 768) {
        setSidebarState('hidden');
      } else if (window.innerWidth < 1024) {
        setSidebarState('compact');
      } else {
        // Only auto-expand if currently hidden (from a resize), not if user manually hid it
        setSidebarState(prev => prev === 'hidden' ? 'expanded' : prev);
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Expose current sidebar width CSS variable for fullscreen drawers/modals
  const sidebarWidthPx = sidebarState === 'hidden' ? 0 : sidebarState === 'compact' ? 80 : 256;
  useEffect(() => {
    document.documentElement.style.setProperty('--admin-sidebar-width', `${sidebarWidthPx}px`);
    return () => {
      document.documentElement.style.removeProperty('--admin-sidebar-width');
    };
  }, [sidebarWidthPx]);

  // Save sidebar state to localStorage (only non-hidden states)
  useEffect(() => {
    if (sidebarState !== 'hidden') {
      localStorage.setItem('sidebar-state', sidebarState);
    }
  }, [sidebarState]);

  // Close sidebar on mobile when navigating to a new page
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setSidebarState('hidden');
    }
  }, [pathname]);

  useEffect(() => {
    if (!firestore) return;
    const unsub = onSnapshot(doc(firestore, 'settings', 'main'), (snap) => {
      if (snap.exists()) setSettings(snap.data());
    });
    return () => unsub();
  }, [firestore]);

  const canShowMessaging = useMemo(() => {
    if (!settings?.messaging?.enabled) return false;
    if (userProfile?.role === 'admin') return true;
    if (userProfile?.role === 'commercial') return settings?.messaging?.allowCommercialMessaging;
    if (userProfile?.role === 'fournisseur') return settings?.messaging?.allowSupplierMessaging;
    if (userProfile?.role === 'transitaire') return settings?.messaging?.allowSupplierMessaging ?? true;
    return true;
  }, [settings, userProfile]);

  const [sidebarTheme, setSidebarTheme] = useState<SidebarTheme>(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('sidebar-theme') : null;
    return (saved === 'light' || saved === 'dark') ? saved as SidebarTheme : 'light';
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('sidebar-theme', sidebarTheme);
    }
  }, [sidebarTheme]);

  const handleSetTheme = (newTheme: SidebarTheme) => {
    setSidebarTheme(newTheme);
  };

  const [logoConfig, setLogoConfig] = useState(() => {
    if (initialSettings?.logoConfig) return initialSettings.logoConfig;
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('sidebar-logo-config');
      if (saved) {
        try {
          return JSON.parse(saved);
        } catch (e) {
          return DEFAULT_LOGO_CONFIG;
        }
      }
    }
    return DEFAULT_LOGO_CONFIG;
  });

  // Sync logoConfig when settings are loaded or changed in real-time
  useEffect(() => {
    const currentSettings = settings || initialSettings;
    if (currentSettings?.logoConfig) {
      const config = { ...currentSettings.logoConfig };
      if (config.text === 'ASSISTANT ESTIMATION') {
        config.text = 'BOT LUMI';
        config.letter = 'B';
      }
      setLogoConfig(config);
    }
  }, [settings?.logoConfig, initialSettings?.logoConfig]);

  const handleSaveLogo = async (newConfig: any) => {
    if (userProfile?.role === 'admin') {
      try {
        const result = await saveSidebarConfig({ logoConfig: newConfig });
        if (result.success) {
          if (newConfig.favicon) {
            const links = document.querySelectorAll("link[rel*='icon']");
            links.forEach((l) => ((l as HTMLLinkElement).href = newConfig.favicon));
          }
          sonnerToast.success(t('Logo saved successfully!'), {
            description: t('The change is applied for all users.'),
          });
        } else {
          sonnerToast.error(t('Error saving logo.'), {
            description: typeof result.error === 'string' ? result.error : t('Please try again.'),
          });
        }
      } catch (error) {
        sonnerToast.error(t('Network error while saving.'));
      }
    }
  };

  const handleSaveOrder = async (newOrder: string[]) => {
    if (userProfile?.role === 'admin') {
      try {
        const result = await saveSidebarConfig({ sidebarOrder: newOrder });
        if (result.success) {
          sonnerToast.success(t('Menu order saved!'), {
            description: t('The new order is applied for all users.'),
          });
        } else {
          sonnerToast.error(t('Error saving order.'), {
            description: typeof result.error === 'string' ? result.error : t('Please try again.'),
          });
        }
      } catch (error) {
        sonnerToast.error(t('Network error while saving.'));
      }
    }
  };

  const handleSaveSiteWebOrder = async (newOrder: string[]) => {
    if (userProfile?.role === 'admin') {
      try {
        const result = await saveSidebarConfig({ sidebarSiteWebOrder: newOrder });
        if (result.success) {
          sonnerToast.success(t('Menu order saved!'), {
            description: t('The new order is applied for all users.'),
          });
        } else {
          sonnerToast.error(t('Error saving order.'), {
            description: typeof result.error === 'string' ? result.error : t('Please try again.'),
          });
        }
      } catch (error) {
        sonnerToast.error(t('Network error while saving.'));
      }
    }
  };

  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isSettingsMenuOpen, setIsSettingsMenuOpen] = useState(false);

  const [isCalculatorOpen, setIsCalculatorOpen] = useState(false);
  const [isAboutOpen, setIsAboutOpen] = useState(false);

  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetMode, setResetMode] = useState<'manual' | 'version'>('manual');
  // Version réellement installée : celle embarquée dans le bundle client chargé.
  const [currentVersion, setCurrentVersion] = useState<string>(APP_VERSION);
  // Version disponible : celle servie au dernier /api/app/version (build du serveur).
  const [newVersion, setNewVersion] = useState<string>();
  const [newSignature, setNewSignature] = useState<string>();
  const [isCheckingVersion, setIsCheckingVersion] = useState(false);
  const [checkFailed, setCheckFailed] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const versionCheckedRef = useRef(false);

  const openManualReset = () => {
    setResetMode('manual');
    setResetDialogOpen(true);
  };

  // ─────────── Vérification de version — SOURCE DE VÉRITÉ UNIQUE ───────────
  // Utilisée par l'auto-check (60 s), le bouton du popup "À propos" et la
  // confirmation post-mise à jour. Écrit l'état partagé currentVersion /
  // newVersion / newSignature + horodatage ; aucun autre chemin ne fait un
  // fetch /api/app/version.
  const performVersionCheck = useCallback(async () => {
    setIsCheckingVersion(true);
    setCheckFailed(false);
    try {
      const res = await fetch('/api/app/version', { cache: 'no-store' });
      if (!res.ok) {
        setCheckFailed(true);
        return null;
      }
      const data = await res.json();
      const latestVersion = `${data.version}`;
      const sig = `${data.signature}`;
      const installedVersion = APP_VERSION;
      const updateAvailable = isVersionNewer(latestVersion, installedVersion);

      setCurrentVersion(installedVersion);
      setNewVersion(updateAvailable ? latestVersion : undefined);
      setNewSignature(updateAvailable ? sig : undefined);
      setLastCheckedAt(Date.now());

      // On mémorise l'état servi pour rester cohérent (même quand à jour).
      localStorage.setItem('app-build-signature', sig);
      localStorage.setItem('app-build-version', latestVersion);

      // ── Confirmation POST-MISE À JOUR (vérification réelle côté serveur) ─
      // Si un update a été demandé (clic "Mettre à jour maintenant"), on a
      // stocké la signature cible. Après le reload, on ne confirme la réussite
      // que si le serveur sert réellement cette signature.
      const pendingUpdate = localStorage.getItem('app-update-pending');
      if (pendingUpdate) {
        if (sig === pendingUpdate) {
          localStorage.removeItem('app-update-pending');
          sonnerToast.success(t('admin.about.updateCompleteTitle') || 'Mise à jour terminée', {
            description: `${t('admin.about.updateCompleteDesc') || 'Vous utilisez maintenant la version'} ${latestVersion}.`,
            id: 'update-confirmed',
            duration: 5000,
          });
        }
        // Signature cible non servie (CDN/rollout en cours) : on garde la clé,
        // le prochain check (60 s) retentera sans harceler (pas de toast d'erreur).
      }

      return { updateAvailable, latestVersion };
    } catch {
      /* réseau indisponible : on retentera au prochain intervalle */
      setCheckFailed(true);
      return null;
    } finally {
      setIsCheckingVersion(false);
    }
  }, [t]);

  // Note : La détection automatique et l'affichage de la popup de mise à jour
  // sont assurés par VersionUpdateDialog monté ci-dessous (strictement réservé à l'espace admin).
  // performVersionCheck reste disponible pour le dialogue "À propos" manuel.

  // Clic sur la version du footer : ouvre le même popup "À propos"
  // (un seul point d'entrée : Header → popup, Footer → popup).
  const openAbout = () => {
    setIsAboutOpen(true);
  };

  // Clic "Mettre à jour maintenant" dans le popup : mémorise la signature cible
  // (pour la confirmation post-reload), ferme le popup puis délègue la purge
  // caches + reload au ResetApplicationDialog existant (mode 'version').
  const handleUpdateNow = () => {
    if (newSignature) {
      try {
        localStorage.setItem('app-update-pending', newSignature);
      } catch { /* storage indisponible : confirmation silencieuse */ }
    }
    setIsAboutOpen(false);
    setResetMode('version');
    setResetDialogOpen(true);
  };

  const handleLogout = async () => {
    await logout();
  };

  const isExpanded = sidebarState === 'expanded';

  return (
    <div
      id="admin-root"
      data-admin-accent={useObsidianShell ? surfaceTheme : undefined}
      style={{ '--admin-sidebar-width': `${sidebarWidthPx}px` } as React.CSSProperties}
      className={cn(
      "relative flex min-h-dvh lg:h-dvh lg:overflow-hidden w-full text-theme-text",
      isShowreelRoute
        ? "bg-[#09090B]"
        : isEstimationNewDark
          ? "admin-obsidian-dark bg-[#050507] text-[#f2f1f5]"
          : isEstimationNewLight
            ? "admin-obsidian-light bg-[#f2f3f7] text-[#111218]"
            : "bg-theme-app"
    )}>
      {/* Mobile Overlay */}
      <AnimatePresence>
        {sidebarState !== 'hidden' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSidebarState('hidden')}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[999] lg:hidden"
          />
        )}
      </AnimatePresence>

      <Sidebar
        state={sidebarState}
        setState={setSidebarState}
        theme={sidebarTheme}
        setTheme={handleSetTheme}
        role={role}
        logoConfig={logoConfig}
        setLogoConfig={setLogoConfig}
        initialOrder={initialSettings?.sidebarOrder}
        onSaveOrder={handleSaveOrder}
        initialSiteWebOrder={initialSettings?.sidebarSiteWebOrder}
        onSaveSiteWebOrder={handleSaveSiteWebOrder}
        onSaveLogo={handleSaveLogo}
        onCheckUpdate={openAbout}
        onOpenAccountDrawer={onOpenAccountDrawer}
        onLogout={handleLogout}
        userName={userProfile?.displayName}
        userEmail={userProfile?.email}
        userAvatar={userProfile?.photoURL}
        userId={userProfile?.uid}
        userRoleName={roleData?.name}
        userRoleColor={roleColor}
        onSettingsSectionSelect={onSettingsSectionChange}
        selectedSettingsSection={activeSettingsSection}
      />

      <div id="admin-main-scroll" className={cn(
        "flex-1 flex flex-col overflow-y-auto custom-scrollbar relative",
        pathname?.startsWith('/admin/site-web/showreel')
          ? "bg-[#09090B]"
          : isEstimationNewDark
            ? "bg-[#050507] text-[#f2f1f5]"
            : isEstimationNewLight
              ? "bg-[#f2f3f7] text-[#111218]"
              : ""
      )}>
        <header className={cn(
          "px-4 py-4 md:px-8 border-b backdrop-blur-md sticky top-0 flex-shrink-0",
          isEstimationNewDark
            ? "z-[60] estimation-new-header estimation-new-header--dark bg-[#050507]/95 text-[#f2f1f5] border-white/10"
            : isEstimationNewLight
              ? "z-[60] estimation-new-header estimation-new-header--light bg-[#f2f3f7]/95 text-[#111218] border-slate-900/10"
              : "z-[40] border-white/5 bg-theme-nav-bg text-theme-nav-text bg-gradient-to-br"
        )}>
          <div className={cn("absolute inset-0 -z-10", isEstimationNewDark ? "bg-black/40" : isEstimationNewLight ? "bg-white/40" : "bg-white/10")} />
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-4 flex-grow">
              {sidebarState === 'hidden' && (
                <button
                  type="button"
                  onClick={() => { setSidebarState('expanded'); }}
                  style={{ zIndex: 50 }}
                  className={cn(
                    "group flex items-center justify-center h-11 w-11 rounded-xl mt-1 border-0 shadow-sm transition-all duration-200 cursor-pointer",
                    "bg-white hover:bg-theme-sidebar-active-bg text-gray-700 hover:text-emerald-500"
                  )}
                  aria-label={t('Show menu')}
                >
                  <Menu className="h-5 w-5 pointer-events-none" />
                </button>
              )}
              {isSettingsPage && (
                <Button
                  variant="outline"
                  size="default"
                  onClick={() => setIsSettingsMenuOpen(true)}
                  className={cn(
                    "group h-11 px-4 rounded-xl mt-2 border-0 shadow-lg transition-all duration-200 lg:hidden",
                    "bg-black text-white hover:bg-zinc-800"
                  )}
                >
                  <div className="flex items-center gap-2">
                    <Settings className="h-4 w-4" />
                    <span className="text-[10px] font-black uppercase tracking-widest">{t('MENU')}</span>
                  </div>
                </Button>
              )}
              <Button
                variant="outline"
                size="icon"
                className={cn(
                  "group h-11 w-11 rounded-xl border-0 shadow-sm transition-all duration-200",
                  "bg-white hover:bg-theme-sidebar-active-bg"
                )}
                onClick={() => router.back()}
                title={t('Previous page')}
              >
                <ChevronDown className="h-5 w-5 transition-all duration-200 text-gray-500 group-hover:text-emerald-500 rotate-90" />
              </Button>
              <div>
                <h1 className={cn(
                  "text-3xl font-bold tracking-tight leading-tight transition-colors duration-200 hidden md:block"
                )} style={{ color: isEstimationNewDark ? '#f2f1f5' : isEstimationNewLight ? '#111218' : 'var(--theme-nav-text)' }}>
                  {pageTitle}
                </h1>
                <p className={cn(
                  "mt-1 text-sm hidden md:block",
                  isEstimationNewDark ? "text-zinc-400" : isEstimationNewLight ? "text-slate-600" : "text-slate-500"
                )}>
                  {pageSubtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3">

              {/* Module PIXIATECH SITE WEB / ADMIN toggle (Administrateur uniquement) */}
              {roleId === 'admin' && role === UserRoleEnum.ADMINISTRATEUR && (
                <button
                  type="button"
                  onMouseEnter={() => { try { router.prefetch(isSiteWeb ? '/admin' : '/admin/site-web/analytics'); } catch {} }}
                  onFocus={() => { try { router.prefetch(isSiteWeb ? '/admin' : '/admin/site-web/analytics'); } catch {} }}
                  onClick={() => {
                    const target = isSiteWeb ? '/admin' : '/admin/site-web/analytics';
                    slideNavigate(isSiteWeb ? 'back' : 'forward', () =>
                      new Promise<void>((resolve) => {
                        pendingNavResolveRef.current = resolve;
                        setTimeout(() => {
                          if (pendingNavResolveRef.current === resolve) {
                            pendingNavResolveRef.current = null;
                            resolve();
                          }
                        }, 400);
                        router.push(target);
                      })
                    );
                  }}
                  title={isSiteWeb ? t('admin.siteWeb.backToAdmin') : t('admin.siteWeb.moduleButton')}
                  aria-label={isSiteWeb ? t('admin.siteWeb.backToAdmin') : t('admin.siteWeb.moduleButton')}
                  data-site-web-btn="true"
                  className={cn(
                    "hidden md:inline-flex items-center gap-2 px-4 h-11 rounded-xl text-white text-xs font-bold transition-all cursor-pointer shadow-sm group shrink-0",
                    isSiteWeb
                      ? "bg-gradient-to-r from-rose-950 to-neutral-900 hover:from-rose-900 hover:to-neutral-800 border border-rose-500/30 hover:border-rose-500/60"
                      : "bg-gradient-to-r from-[#0d2a10] to-neutral-900 hover:from-[#133d18] hover:to-neutral-800 border border-[rgba(var(--ui-accent-rgb),0.3)] hover:border-[rgba(var(--ui-accent-rgb),0.6)]"
                  )}
                >
                  {isSiteWeb ? (
                    <UserCog className="w-3.5 h-3.5 text-rose-400 group-hover:scale-110 transition-transform" />
                  ) : (
                    <Globe className="w-3.5 h-3.5 text-[color:var(--ui-accent)] group-hover:scale-110 transition-transform" />
                  )}
                  <span className="tracking-wide text-white">PIXIATECH</span>
                  <span
                    className={cn(
                      "text-[9px] px-1.5 py-0.5 rounded font-mono font-bold text-white",
                      isSiteWeb
                        ? "bg-rose-500/20 border border-rose-500/30"
                        : "bg-[#1a3821] border border-[rgba(var(--ui-accent-rgb),0.3)]"
                    )}
                  >
                    {isSiteWeb ? 'ADMIN' : 'SITE WEB'}
                  </span>
                </button>
              )}

              {/* 0. Réinitialiser / Mettre à jour l'application */}
              <AnimatedButton
                variant="ghost"
                onClick={openManualReset}
                title={t('admin.reset.title')}
                aria-label={t('admin.reset.title')}
                className="hidden md:inline-flex"
              >
                {t('admin.reset.shortLabel')}
              </AnimatedButton>

              {/* 0.5. À propos (popup version / mise à jour) */}
              <Button
                variant="ghost"
                size="icon"
                onClick={openAbout}
                title={t('admin.about.title')}
                aria-label={t('admin.about.title')}
                className={cn(
                  "group h-11 w-11 rounded-xl shadow-sm transition-all duration-200 hidden md:flex",
                  "bg-white hover:bg-theme-sidebar-active-bg"
                )}
              >
                <Info className={cn(
                  "h-5 w-5 transition-colors",
                  "text-gray-500 group-hover:text-blue-500"
                )} />
                <span className="sr-only">{t('admin.about.title')}</span>
              </Button>

              {/* 1. Calculatrice flottante */}
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setIsCalculatorOpen(prev => !prev)}
                title={t('Calculator')}
                className={cn(
                  "group h-11 w-11 rounded-xl shadow-sm transition-all duration-200 hidden md:flex",
                  isCalculatorOpen
                    ? "bg-black text-white"
                    : "bg-white hover:bg-theme-sidebar-active-bg"
                )}
              >
                <Calculator className={cn(
                  "h-5 w-5 transition-colors",
                  isCalculatorOpen
                    ? "text-indigo-400"
                    : "text-gray-500 group-hover:text-indigo-400"
                )} />
                <span className="sr-only">{t('Calculator')}</span>
              </Button>

              {/* ── 2. Notifications ── */}
              <NotificationBell userRole={userProfile?.role} />

              {/* ── 3. Access the front-end site (Globe icon) ── */}
              <Button
                variant="ghost"
                size="icon"
                onClick={() => openSiteAccess(isSiteWeb ? 'web' : 'admin')}
                title={isSiteWeb ? t('admin.siteAccess') : t('admin.accessApplication')}
                className={cn(
                  "group h-11 w-11 rounded-xl shadow-sm transition-all duration-200 hidden md:flex",
                  "bg-white hover:bg-theme-sidebar-active-bg"
                )}
              >
                <Globe className={cn(
                  "h-5 w-5 transition-colors",
                  "text-gray-400 group-hover:text-emerald-500"
                )} />
                <span className="sr-only">{isSiteWeb ? t('admin.siteAccess') : t('admin.accessApplication')}</span>
              </Button>

              {/* ── 4. Boutique (Store icon) ── */}
              <Button
                variant="ghost"
                size="icon"
                onClick={() => window.open('/boutique', '_blank')}
                title={t('admin.boutique')}
                className={cn(
                  "group h-11 w-11 rounded-xl shadow-sm transition-all duration-200 hidden md:flex",
                  "bg-white hover:bg-theme-sidebar-active-bg"
                )}
              >
                <Store className={cn(
                  "h-5 w-5 transition-colors",
                  "text-gray-400 group-hover:text-orange-500"
                )} />
                <span className="sr-only">{t('admin.boutique')}</span>
              </Button>

              {/* ── 5. Plein écran ── */}
              <FullscreenToggle
                className="hidden md:flex bg-white hover:bg-theme-sidebar-active-bg"
                hoverColor="#2563EB"
                labelEnter={
                  !t('admin.fullscreen.enter') || t('admin.fullscreen.enter') === 'admin.fullscreen.enter'
                    ? (locale === 'en' ? 'Full screen' : locale === 'zh-CN' ? '全屏' : 'Plein écran')
                    : t('admin.fullscreen.enter')
                }
                labelExit={
                  !t('admin.fullscreen.exit') || t('admin.fullscreen.exit') === 'admin.fullscreen.exit'
                    ? (locale === 'en' ? 'Exit full screen' : locale === 'zh-CN' ? '退出全屏' : 'Quitter le plein écran')
                    : t('admin.fullscreen.exit')
                }
              />

              {/* ── Global Theme & Surface Switcher ── */}
              {useObsidianShell && (
                <div
                  className={cn(
                    'relative hidden md:flex items-center gap-1 rounded-xl border p-1',
                    isEstimationNewDark
                      ? 'border-white/10 bg-[#161619]'
                      : 'border-slate-900/12 bg-slate-100/90'
                  )}
                >
                  <button
                    type="button"
                    onClick={() => applyGlobalTheme(estimationNewTheme === 'dark' ? 'light' : 'dark')}
                    aria-label={estimationNewTheme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}
                    title={estimationNewTheme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors"
                  >
                    {estimationNewTheme === 'dark' ? (
                      <Moon className="h-4 w-4" />
                    ) : (
                      <Sun className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSurfaceMenuOpen((prev) => !prev)}
                    aria-label="Choisir le thème visuel"
                    title="Choisir le thème visuel"
                    className="inline-flex h-8 items-center gap-1 rounded-lg px-2 transition-colors"
                  >
                    <span
                      className="h-3 w-3 rounded-full ring-2 ring-white/20"
                      style={{
                        backgroundColor:
                          surfaceTheme === 'mauve'
                            ? '#a855f7'
                            : surfaceTheme === 'blue'
                              ? '#3b82f6'
                              : surfaceTheme === 'green'
                                ? '#10b981'
                                : '#f97316',
                      }}
                    />
                    <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', surfaceMenuOpen && 'rotate-180')} />
                  </button>

                  {surfaceMenuOpen && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setSurfaceMenuOpen(false)} />
                      <div className="bg-white absolute right-0 top-full z-50 mt-2 w-64 rounded-2xl border p-1.5 shadow-2xl">
                        <div className="px-2.5 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-wider opacity-60">
                          Style de l’interface
                        </div>
                        {[
                          { id: 'amber' as const, label: 'Obsidienne Ambre', desc: 'Carbone mat & cuivre lumineux', bg: '#0d0d10', dot: '#f97316' },
                          { id: 'mauve' as const, label: 'Obsidienne Mauve', desc: 'Carbone mat & violet néon', bg: '#0d0d10', dot: '#a855f7' },
                          { id: 'blue' as const, label: 'Obsidienne Bleu', desc: 'Carbone mat & bleu cobalt', bg: '#0d0d10', dot: '#3b82f6' },
                          { id: 'green' as const, label: 'Obsidienne Vert', desc: 'Carbone mat & émeraude', bg: '#0d0d10', dot: '#10b981' },
                        ].map((opt) => {
                          const active = surfaceTheme === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                applyGlobalSurface(opt.id);
                                setSurfaceMenuOpen(false);
                              }}
                              className={cn(
                                'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors',
                                active && 'ring-1 ring-orange-500/45',
                              )}
                            >
                              <span
                                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-white/15"
                                style={{ backgroundColor: opt.bg }}
                              >
                                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: opt.dot }} />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block text-xs font-semibold">{opt.label}</span>
                                <span className="block truncate text-[10.5px] opacity-65">{opt.desc}</span>
                              </span>
                              {active && <Check className="h-3.5 w-3.5 shrink-0 text-orange-400" />}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              )}

              <div className={cn("h-9 w-px mx-1 hidden sm:block", "bg-gray-200")} />

              {/* ── 5. Language Switcher (role-aware: fournisseur = FR/EN/中文, others = FR/EN) ── */}
              {(() => {
                const isFournisseur = roleId === 'fournisseur';
                const nextLocale = isFournisseur
                  ? locale === 'fr' ? 'en' : locale === 'en' ? 'zh-CN' : 'fr'
                  : locale === 'fr' ? 'en' : 'fr';
                const flagSrc = locale === 'fr' ? '/flags/fr.svg' : locale === 'en' ? '/flags/us.svg' : '/flags/cn.svg';
                const flagAlt = locale === 'fr' ? 'FR' : locale === 'en' ? 'EN' : 'CN';
                const label = locale === 'fr' ? 'FR' : locale === 'en' ? 'EN' : '中文';
                return (
                  <Button
                    variant="ghost"
                    onClick={() => setLocale(nextLocale as any)}
                    title={t('admin.switchLanguage')}
                    className={cn(
                      "group h-11 rounded-xl shadow-sm transition-all duration-200 hidden md:flex items-center gap-1.5 px-2.5",
                      "bg-white hover:bg-theme-sidebar-active-bg hover:text-blue-700"
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={flagSrc} alt={flagAlt} className="h-3.5 w-5 rounded-[2px] object-cover shadow-sm shrink-0" />
                    <span className="text-[11px] font-black uppercase tracking-wider">{label}</span>
                  </Button>
                );
              })()}

              {/* ── Mobile More Actions ── */}
              <div className="relative md:hidden">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setMobileActionsOpen(!mobileActionsOpen)}
                  title={t('More actions')}
                  className="h-11 w-11 rounded-xl bg-white shadow-sm"
                >
                  <MoreHorizontal className="h-5 w-5 text-gray-500" />
                </Button>
                {mobileActionsOpen && (
                  <>
                    <div className="fixed inset-0 z-50" onClick={() => setMobileActionsOpen(false)} />
                    <div className="absolute right-0 top-full mt-2 z-50 w-48 bg-white rounded-2xl shadow-xl border border-gray-200 py-2 overflow-hidden">
                      <button
                        onClick={() => { setIsCalculatorOpen(prev => !prev); setMobileActionsOpen(false); }}
                        className="flex items-center gap-3 w-full px-4 py-3 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
                      >
                        <Calculator className="w-4 h-4 text-indigo-500" />
                        {t('admin.floatingCalculator')}
                      </button>
                      <button
                        onClick={() => { setIsAboutOpen(true); setMobileActionsOpen(false); }}
                        className="flex items-center gap-3 w-full px-4 py-3 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
                      >
                        <Info className="w-4 h-4 text-blue-500" />
                        {t('admin.about.title')}
                      </button>
                      <button
                        onClick={() => { openSiteAccess(isSiteWeb ? 'web' : 'admin'); setMobileActionsOpen(false); }}
                        className="flex items-center gap-3 w-full px-4 py-3 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
                      >
                        <Globe className="w-4 h-4 text-emerald-500" />
                        {isSiteWeb ? t('admin.siteAccess') : t('admin.accessApplication')}
                      </button>
                      <button
                        onClick={() => { window.open('/boutique', '_blank'); setMobileActionsOpen(false); }}
                        className="flex items-center gap-3 w-full px-4 py-3 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
                      >
                        <Store className="w-4 h-4 text-orange-500" />
                        {t('admin.boutique')}
                      </button>
                      {(() => {
                        const isFournisseur = roleId === 'fournisseur';
                        const nextLocale = isFournisseur
                          ? locale === 'fr' ? 'en' : locale === 'en' ? 'zh-CN' : 'fr'
                          : locale === 'fr' ? 'en' : 'fr';
                        const flagSrc = locale === 'fr' ? '/flags/fr.svg' : locale === 'en' ? '/flags/us.svg' : '/flags/cn.svg';
                        const flagAlt = locale === 'fr' ? 'FR' : locale === 'en' ? 'EN' : 'CN';
                        const label = locale === 'fr' ? 'FR' : locale === 'en' ? 'EN' : '中文';
                        return (
                          <button
                            onClick={() => { setLocale(nextLocale as any); setMobileActionsOpen(false); }}
                            className="flex items-center gap-3 w-full px-4 py-3 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={flagSrc} alt={flagAlt} className="w-4 h-4 rounded-[2px] object-cover" />
                            {t('admin.switchLanguage')} — {label}
                          </button>
                        );
                      })()}
                    </div>
                  </>
                )}
              </div>

              {userProfile && (
                <div className="flex items-center gap-2.5">
                  <RolePreviewSwitcher />
                  <div className="relative group/profile">
                    <button
                      onClick={() => setIsProfileOpen(!isProfileOpen)}
                      className="flex items-center p-0.5 rounded-full hover:ring-2 hover:ring-blue-500 transition-all outline-none"
                    >
                      <div className="w-10 h-10 rounded-full overflow-hidden border-2 border-white shadow-sm relative">
                        <img
                          src={getAvatarUrl(userProfile.photoURL, userProfile.role, userProfile.displayName)}
                          alt={userProfile.displayName}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className={cn(
          "min-h-0",
          isShowreelRoute
            ? "flex-1 p-0 bg-[#09090B]"
            : isEstimationNewRoute
              ? cn(
                  "flex-1 flex flex-col p-0 w-full",
                  isEstimationNewDark ? "bg-[#050507]" : "bg-[#f2f3f7]",
                )
              : pathname === '/admin/messages'
                ? cn(
                    "h-[calc(100dvh-88px)] overflow-hidden p-4 md:p-6 w-full",
                    isEstimationNewDark ? "bg-[#050507]" : isEstimationNewLight ? "bg-[#f2f3f7]" : "bg-theme-app",
                  )
                : cn(
                    "flex-1 px-4 py-4 md:px-6 md:py-6",
                    isEstimationNewDark ? "bg-[#050507]" : isEstimationNewLight ? "bg-[#f2f3f7]" : "bg-theme-app",
                  )
        )}>
          {children}
        </main>
      </div>

      {/* ── Calculatrice flottante (toujours au premier plan, draggable) ── */}
      <FloatingCalculator
        isOpen={isCalculatorOpen}
        onClose={() => setIsCalculatorOpen(false)}
      />

      {/* ── Dialogue automatique de nouvelle version (admin connecté uniquement) ── */}
      <VersionUpdateDialog />

      {/* ── Réinitialisation / mise à jour de l'application ── */}
      <ResetApplicationDialog
        open={resetDialogOpen}
        onOpenChange={setResetDialogOpen}
        mode={resetMode}
        currentVersion={currentVersion}
        newVersion={newVersion}
        targetSignature={newSignature}
      />

      {/* ── À propos : version, build et mise à jour (même vérification que l'auto-check) ── */}
      <AboutApplicationDialog
        open={isAboutOpen}
        onOpenChange={setIsAboutOpen}
        currentVersion={currentVersion}
        newVersion={newVersion}
        isChecking={isCheckingVersion}
        lastCheckedAt={lastCheckedAt}
        checkFailed={checkFailed}
        onCheckUpdate={performVersionCheck}
        onUpdateNow={handleUpdateNow}
      />

      <AnimatePresence>
        {isProfileOpen && userProfile && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsProfileOpen(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100]"
            />
            <motion.div
              drag="y"
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0, bottom: 0.8 }}
              onDragEnd={(_, info) => {
                if (info.offset.y > 150 || info.velocity.y > 500) {
                  setIsProfileOpen(false);
                }
              }}
              initial={{ opacity: 0, y: '100%' }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className={cn(
                "fixed left-0 right-0 bottom-0 z-[101] rounded-t-[32px] p-6 pb-12 shadow-2xl overflow-hidden",
                "bg-white border-t border-gray-100",
                "md:absolute md:inset-auto md:right-6 md:top-24 md:bottom-auto md:w-72 md:rounded-[24px] md:p-0 md:pb-0 md:shadow-[0_20px_50px_rgba(0,0,0,0.2)] md:border md:border-gray-200/50 md:z-[101] md:backdrop-blur-none",
                isEstimationNewDark && "estimation-new-profile-menu estimation-new-profile-menu--dark",
                isEstimationNewLight && "estimation-new-profile-menu estimation-new-profile-menu--light"
              )}
            >
              <div className="absolute inset-0 bg-white -z-10" />
              <div className="w-12 h-1.5 bg-zinc-200 rounded-full mx-auto mb-6 md:hidden" />

              <div className="p-6 md:p-6 border-b border-gray-50">
                <div className="flex items-center justify-between mb-1 md:block">
                  <div>
                    <h4 className="text-lg font-black text-gray-900 leading-none">{userProfile.displayName}</h4>
                    <p className="text-[10px] font-bold text-[#c6ff00] uppercase tracking-[0.2em] mt-2 bg-black w-fit px-2 py-0.5 rounded-sm">{roleName}</p>
                  </div>
                  <button onClick={() => setIsProfileOpen(false)} className="md:hidden w-10 h-10 flex items-center justify-center bg-gray-100 rounded-full text-gray-400">
                    <X size={20} />
                  </button>
                </div>
              </div>

              <div className="p-2 md:p-2 flex flex-col">
                <Link
                  href={`/admin/users/${userProfile.uid}`}
                  onClick={() => setIsProfileOpen(false)}
                  className="flex items-center justify-between px-4 py-4 hover:bg-gray-50 transition-all group/item border-b border-gray-100"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-blue-50 flex items-center justify-center text-blue-500 group-hover/item:scale-110 transition-transform shadow-sm">
                      <User size={20} strokeWidth={2.5} />
                    </div>
                    <span className="text-sm font-bold text-gray-700 uppercase tracking-wide">{t('admin.profile')}</span>
                  </div>
                  <ChevronDown className="w-4 h-4 text-gray-300 -rotate-90" />
                </Link>

                <Link
                  href="/admin/settings"
                  onClick={() => setIsProfileOpen(false)}
                  className="flex items-center justify-between px-4 py-4 hover:bg-gray-50 transition-all group/item border-b border-gray-100"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-zinc-100 flex items-center justify-center text-zinc-500 group-hover/item:scale-110 transition-transform shadow-sm">
                      <Settings size={20} strokeWidth={2.5} />
                    </div>
                    <span className="text-sm font-bold text-gray-700 uppercase tracking-wide">{t('admin.settings')}</span>
                  </div>
                  <ChevronDown className="w-4 h-4 text-gray-300 -rotate-90" />
                </Link>

                <a
                  href={getSiteAccessPath(isSiteWeb ? 'web' : 'admin')}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setIsProfileOpen(false)}
                  className="flex items-center justify-between px-4 py-4 hover:bg-gray-50 transition-all group/item border-b border-gray-100"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-50 flex items-center justify-center text-emerald-500 group-hover/item:scale-110 transition-transform shadow-sm">
                      <Globe size={20} strokeWidth={2.5} />
                    </div>
                    <span className="text-sm font-bold text-gray-700 uppercase tracking-wide">{isSiteWeb ? t('admin.siteAccess') : t('admin.accessApplication')}</span>
                  </div>
                  <ChevronDown className="w-4 h-4 text-gray-300 -rotate-90" />
                </a>

                <button
                  onClick={handleLogout}
                  className="flex items-center justify-between px-4 py-6 hover:bg-red-50 transition-all group/logout"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-red-50 flex items-center justify-center text-red-500 group-hover/logout:scale-110 transition-transform shadow-sm">
                      <LogOut size={20} strokeWidth={2.5} />
                    </div>
                    <span className="text-sm font-bold text-red-600 uppercase tracking-wide">{t('admin.logout')}</span>
                  </div>
                  <ChevronDown className="w-4 h-4 text-red-200 -rotate-90" />
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isSettingsMenuOpen && isSettingsPage && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsSettingsMenuOpen(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-md z-[70]"
            />
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="fixed right-0 top-0 h-full w-full max-w-[320px] bg-[#F8FAFC] z-[80] shadow-2xl flex flex-col border-l border-white/20"
            >
               <div className="p-4 flex items-center justify-between border-b border-gray-100 bg-white">
                 <h2 className="text-lg font-black uppercase tracking-tighter text-gray-900">{t('admin.menu')}</h2>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setIsSettingsMenuOpen(false)}
                  className="rounded-xl hover:bg-theme-sidebar-active-bg hover:text-theme-sidebar-active-text transition-all h-8 w-8"
                >
                  <X size={18} />
                </Button>
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-1.5 custom-scrollbar">
                {[
                  { id: 'general', label: t('admin.settingsMenu.general'), icon: Settings, color: 'text-blue-600', bg: 'bg-blue-100/80', href: '/admin/settings/general' },
                  { id: 'content', label: t('admin.settingsMenu.content'), icon: FileText, color: 'text-emerald-600', bg: 'bg-emerald-100/80', href: '/admin/settings/content' },
                  { id: 'appearance', label: t('admin.settingsMenu.appearance'), icon: Palette, color: 'text-pink-600', bg: 'bg-pink-100/80', href: '/admin/settings/themes' },
                  { id: 'wizard', label: t('admin.settingsMenu.wizard', { defaultValue: 'Assistant & Images' }), icon: Wand2, color: 'text-indigo-600', bg: 'bg-indigo-100/80', href: '/admin/settings/wizard' },
                  { id: 'livraison', label: t('admin.settingsMenu.delivery'), icon: Truck, color: 'text-cyan-600', bg: 'bg-cyan-100/80', href: '/admin/settings/livraison' },
                  { id: 'labor', label: t('admin.settingsMenu.labor'), icon: HardHat, color: 'text-orange-600', bg: 'bg-orange-100/80', href: '/admin/settings/main-doeuvre' },
                  { id: 'pdf', label: t('admin.settingsMenu.pdf'), icon: FileType, color: 'text-rose-600', bg: 'bg-rose-100/80', href: '/admin/settings/pdf' },
                  { id: 'messaging', label: t('admin.settingsMenu.messaging'), icon: MessageSquare, color: 'text-blue-600', bg: 'bg-blue-100/80', href: '/admin/settings/messaging' },
                  { id: 'emergency', label: t('admin.settingsMenu.emergency', { defaultValue: 'Urgence' }), icon: AlertTriangle, color: 'text-red-600', bg: 'bg-red-100/80', href: '/admin/settings/emergency' },
                  { id: 'software', label: t('admin.settingsMenu.software', { defaultValue: 'Serveur SMTP' }), icon: Mail, color: 'text-slate-600', bg: 'bg-slate-100/80', href: '/admin/settings/software' },
                  { id: 'email-verification', label: t('admin.emailVerification', { defaultValue: 'Vérification Email' }), icon: ShieldCheck, color: 'text-indigo-600', bg: 'bg-indigo-100/80', href: '/admin/settings/email-verification' },
                  { id: 'flow', label: t('admin.settingsMenu.flow', { defaultValue: 'Parcours client' }), icon: Zap, color: 'text-orange-600', bg: 'bg-orange-100/80', href: '/admin/settings/flow' },
                  { id: 'paypal', label: 'PayPal', icon: CreditCard, color: 'text-blue-600', bg: 'bg-blue-100/80', href: '/admin/settings/paypal' },
                  { id: 'track', label: t('admin.settingsMenu.track'), icon: Package, color: 'text-indigo-600', bg: 'bg-indigo-100/80', href: '/admin/settings/track' },
                 ].map((item) => (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={() => setIsSettingsMenuOpen(false)}
                    className={cn(
                      "w-full flex items-center gap-3 p-2.5 rounded-2xl transition-all duration-300 group",
                      pathname === item.href 
                        ? "bg-theme-sidebar-active-bg text-theme-sidebar-active-text shadow-xl translate-x-1" 
                        : "bg-white text-gray-500 hover:bg-gray-50 border border-gray-100 hover:border-gray-200"
                    )}
                  >
                    <div className={cn(
                      "h-8 w-8 rounded-full flex items-center justify-center transition-all flex-shrink-0",
                      pathname === item.href ? "bg-white/10" : item.bg
                    )}>
                      <item.icon className={cn(
                        "w-4.5 h-4.5 transition-all duration-300",
                        pathname === item.href ? "text-white scale-110" : item.color
                      )} />
                    </div>
                    <span className="font-black uppercase tracking-wider text-[11px] md:text-xs">{item.label}</span>
                  </Link>
                ))}
              </div>

              <div className="p-3 bg-white border-t border-gray-100 mt-auto">
                <Button
                  variant="outline"
                  className="w-full rounded-2xl h-10 font-bold uppercase tracking-widest text-[10px] border-gray-200 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-100 transition-all gap-2"
                  onClick={() => {
                    setIsSettingsMenuOpen(false);
                    setSidebarState('expanded');
                  }}
                >
                  <LayoutDashboard size={14} />
                  {t('MENU')}
                </Button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
};

export function AdminLayoutContent({ children }: { children: React.ReactNode }) {
  const { user, userProfile, isUserLoading: authLoading } = useUser();
  const pathname = usePathname();
  const router = useRouter();
  const { toast } = useToast();
  const { t } = useI18n();

  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [localLoading, setLocalLoading] = useState(true);
  const [activeSettingsSection, setActiveSettingsSection] = useState<SettingsSection>('general');
  const isSettingsPage = pathname.startsWith('/admin/settings');
  console.log('[AdminLayoutContent] pathname:', pathname, 'isSettingsPage:', isSettingsPage, 'activeSettingsSection:', activeSettingsSection);

  const handleSettingsSectionChange = (section: SettingsSection) => {
    console.log('[AdminLayoutContent] handleSettingsSectionChange called:', section);
    setActiveSettingsSection(section);
  };

  // Timeout fallback - if loading takes more than 5s, display the content anyway
  const [forceLoaded, setForceLoaded] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      if (localLoading || authLoading) {
        console.warn('Loading timeout - forcing content display');
        setForceLoaded(true);
      }
    }, 5000);
    return () => clearTimeout(timer);
  }, [localLoading, authLoading]);

  const isUserLoading = authLoading && !forceLoaded;

// Determine initial settings section from pathname
   useEffect(() => {
     if (pathname.includes('/settings/images')) setActiveSettingsSection('wizard');
     else if (pathname.includes('/settings/content')) setActiveSettingsSection('content');
     else if (pathname.includes('/settings/themes') || pathname.includes('/settings/appearance')) setActiveSettingsSection('appearance');
     else if (pathname.includes('/settings/wizard')) setActiveSettingsSection('wizard');
     else if (pathname.includes('/settings/livraison')) setActiveSettingsSection('livraison');
     else if (pathname.includes('/settings/main-doeuvre')) setActiveSettingsSection('main-doeuvre');
     else if (pathname.includes('/settings/pdf')) setActiveSettingsSection('pdf');
     else if (pathname.includes('/settings/emergency')) setActiveSettingsSection('emergency');
     else if (pathname.includes('/settings/software')) setActiveSettingsSection('software');
     else setActiveSettingsSection('general');
   }, [pathname]);

  const firestore = useFirestore();
  const auth = useAuth();

  // POINT 3 — la requête des rôles ne doit jamais rester figée à `null`.
  // Elle dépendait d'un `isUserLoading` qui bascule à `false` via un timer de
  // 5 s : si l'auth Firebase hadn't pas encore réhydraté à ce moment-là, la
  // requête restait nulle, le menu latéral se vidait et rien ne la ressuscitait
  // au retour de PixiaTech Web. On se base donc sur l'auth réel, et on
  // reconstruit la requête dès que l'utilisateur revient.
  const [authEpoch, setAuthEpoch] = useState(0);
  useEffect(() => {
    if (!auth) return;
    const revalidate = () => setAuthEpoch((n) => n + 1);
    document.addEventListener('visibilitychange', revalidate);
    window.addEventListener('pageshow', revalidate);
    window.addEventListener('focus', revalidate);
    return () => {
      document.removeEventListener('visibilitychange', revalidate);
      window.removeEventListener('pageshow', revalidate);
      window.removeEventListener('focus', revalidate);
    };
  }, [auth]);

  const rolesQuery = useMemoFirebase(
    () => (firestore && auth.currentUser) ? query(collection(firestore, 'roles'), orderBy('name')) : null,
    [firestore, auth.currentUser, authEpoch]
  );
  const { data: roles } = useCollection<UserRole>(rolesQuery, { suppressPermissionError: true });

  const fetchData = useCallback(async () => {
    // Settings feed the sidebar/header; themes are no longer required to display
    // the layout — they load lazily inside the theme selector.
    if (!settings) {
      setLocalLoading(true);
      try {
        const fetchedSettings = await getSettings();
        setSettings(fetchedSettings);
      } catch (error) {
        toast({ variant: 'destructive', title: t('Error'), description: t('Unable to load initial data.') });
      } finally {
        setLocalLoading(false);
      }
    }
  }, [settings, toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const { effectiveAdminRole } = useRolePreview();
  const effectiveRole = (effectiveAdminRole || userProfile?.role) as 'admin' | 'fournisseur' | 'commercial' | 'transitaire' | undefined;

  useEffect(() => {
    if (userProfile && effectiveRole) {
      // Check route permissions against the active preview/real role
      if (!canAccessRoute(effectiveRole, pathname)) {
        if (effectiveRole === 'admin') {
          router.push('/admin');
        } else if (effectiveRole === 'transitaire') {
          router.push('/admin/transitaire');
        } else {
          router.push('/admin/quote-requests');
        }
      }
    }
  }, [pathname, userProfile, effectiveRole, router]);

  const childrenWithProps = useMemo(() => {
    return React.Children.map(children, (child) => {
      if (React.isValidElement(child)) {
        let props: any = {};

        if ((child.type as any).displayName === 'ThemesPage') {
          props.onDataChange = fetchData;
        }

        return React.cloneElement(child as React.ReactElement<any>, props);
      }
      return child;
    });
  }, [children, fetchData]);

  const buildMainNavItems = () => {
    if (effectiveRole === 'fournisseur') {
      return [
        { href: '/admin', label: t('admin.dashboard'), icon: LayoutGrid, exact: true, color: 'text-blue-500', subtitle: t('admin.dashboardSubtitle') },
        { href: '/admin/quote-requests', label: t('admin.estimations'), icon: ListTodo, exact: false, color: 'text-orange-500', subtitle: t('admin.estimationsSubtitle') },
      ];
    }
    if (effectiveRole === 'transitaire') {
      return [
        { href: '/admin', label: t('admin.dashboard'), icon: LayoutGrid, exact: true, color: 'text-blue-500', subtitle: t('admin.dashboardSubtitle') },
        { href: '/admin/transitaire', label: 'Commandes & Suivi', icon: Truck, exact: false, color: 'text-sky-500', subtitle: 'Commandes attribuées et numéros de suivi' },
      ];
    }
    if (effectiveRole === 'commercial') {
      return [
        { href: '/admin', label: t('admin.dashboard'), icon: LayoutGrid, exact: true, color: 'text-blue-500', subtitle: t('admin.dashboardSubtitle') },
        { href: '/admin/quote-requests', label: t('admin.estimations'), icon: ListTodo, exact: false, color: 'text-orange-500', subtitle: t('admin.estimationsSubtitle') },
        { href: '/admin/factures', label: t('admin.factures.title'), icon: Receipt, exact: false, color: 'text-teal-500', subtitle: t('admin.factures.subtitle') },
      ];
    }
    return [
      { href: '/admin', label: t('admin.dashboard'), icon: LayoutGrid, exact: true, color: 'text-blue-500', subtitle: t('admin.dashboardSubtitle') },
      { href: '/admin/quote-requests', label: t('admin.estimations'), icon: ListTodo, exact: false, color: 'text-orange-500', subtitle: t('admin.estimationsSubtitle') },
      { href: ESTIMATION_NEW_ROUTE, label: ESTIMATION_NEW_LABEL, icon: Sparkles, exact: false, color: 'text-amber-500', subtitle: 'Nouveau module Estimation (admin)' },
      { href: '/admin/factures', label: t('admin.factures.title'), icon: Receipt, exact: false, color: 'text-teal-500', subtitle: t('admin.factures.subtitle') },
      { href: '/admin/produits', label: t('admin.products'), icon: Package, exact: false, color: 'text-yellow-500', subtitle: t('admin.productsSubtitle') },
      { href: '/admin/membres', label: t('admin.memberSpace'), icon: Users, exact: true, color: 'text-violet-500', subtitle: t('admin.memberManagement') },
      { href: '/admin/users', label: t('admin.users'), icon: Users, exact: true, color: 'text-emerald-500', subtitle: '' },
      { href: '/admin/settings', label: t('admin.settings'), icon: Settings, exact: true, color: 'text-fuchsia-500', subtitle: t('admin.settingsSubtitle') },
      { href: '/admin/history', label: t('admin.history'), icon: History, exact: true, color: 'text-blue-400', subtitle: t('admin.historySubtitle') },
    ];
  };

  const buildSecondaryNavItems = () => {
    const items: any[] = [];
    if (userProfile?.uid) {
      items.push({ href: `/admin/users/${userProfile.uid}`, label: t('admin.myProfile'), icon: User, exact: true, color: 'text-purple-500', subtitle: t('admin.profileSubtitle') });
    }
    return items;
  };

  const mainNavItems = buildMainNavItems();
  const secondaryNavItems = buildSecondaryNavItems();
  const allNavItems = [...mainNavItems, ...secondaryNavItems];

  const activeNavItem = useMemo(() => {
    const sorted = [...allNavItems].sort((a, b) => b.href.length - a.href.length);
    return sorted.find(item => {
      if (item.href === '/admin' && pathname === '/admin') return true;
      return item.href !== '/admin' && pathname.startsWith(item.href);
    });
  }, [allNavItems, pathname]);

  const pageTitle = activeNavItem?.label || t('admin.dashboard');
  const pageSubtitle = activeNavItem?.subtitle || t('admin.dashboardSubtitle');

  if ((isUserLoading || localLoading) && !forceLoaded) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center">
        <LiquidLoader size={40} />
      </div>
    );
  }

  return (
    <SidebarContentWrapper
      children={isSettingsPage ? <SettingsContent initialSection={activeSettingsSection} onSectionChange={handleSettingsSectionChange} /> : childrenWithProps}
      pageTitle={pageTitle}
      pageSubtitle={pageSubtitle}
      headerColor={activeNavItem?.color || 'text-gray-900'}
      userProfile={userProfile}
      roles={roles || []}
      logout={logout}
      mainNavItems={mainNavItems}
      secondaryNavItems={secondaryNavItems}
      activeSettingsSection={activeSettingsSection}
      onSettingsSectionChange={handleSettingsSectionChange}
      isSettingsPage={isSettingsPage}
      role={effectiveRole ? mapRoleToUserRoleEnum(effectiveRole) : undefined}
      onOpenAccountDrawer={() => { }}
      initialSettings={settings}
    />
  );
}
