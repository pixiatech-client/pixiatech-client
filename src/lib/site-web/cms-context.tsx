'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { DEFAULT_CMS_SETTINGS, type CmsBackendSettings, type CmsFieldTranslation, type CmsPageData } from './cms-types';
import {
  CMS_DEFAULT_LANG,
  CMS_LANGUAGES,
  CMS_SOURCE_LANG,
  getCmsFieldTranslation,
  getCmsText,
  normalizeLang,
  setCmsFieldTranslation,
} from './cms-i18n';
import {
  isInsideCmsPreviewIframe,
  RESPONSIVE_SECTION_STYLE_KEYS,
  SHARED_ELEMENT_CONTENT_KEYS,
  viewportModeStore,
  type CmsViewportMode,
  type ResponsiveDeviceBag,
} from '@/web/cms/responsive-mode';

const STORAGE_KEY = 'pixiatech_site_web_pages_v3';
const SETTINGS_STORAGE_KEY = 'pixiatech_site_web_settings_v3';

// Évite d'importer statiquement data/pixel-tech-web-pages.json dans le bundle client :
// en dev, chaque écriture dans ce fichier JSON déclencherait sinon un rechargement Fast Refresh.
// Les données serveur sont chargées au montage via /api/site-web/pages (avec fallback localStorage).
const DEFAULT_PAGES: Record<string, CmsPageData> = {};

// Fallback localStorage de données UNIQUEMENT (jamais utilisé comme preuve d'authentification).
function loadLocalPages(): Record<string, CmsPageData> | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function loadLocalSettings(): Partial<CmsBackendSettings> | null {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function pagesWithLocal(initialPages?: Record<string, CmsPageData>): Record<string, CmsPageData> {
  // Le serveur a fourni les pages (rendu SSR) : c'est la seule source du premier
  // rendu. Le localStorage ne doit jamais s'y substituer ni s'y ajouter — une page
  // absente du payload serveur est absente, pas remplacée par un cache local périmé.
  if (initialPages) {
    return { ...DEFAULT_PAGES, ...initialPages };
  }
  const local = typeof window !== 'undefined' ? loadLocalPages() : null;
  return {
    ...DEFAULT_PAGES,
    ...(local || {}),
  };
}

interface CmsContextType {
  isAdmin: boolean;
  adminChecked: boolean;
  isEditing: boolean;
  selectedBlockId: string | null;
  pages: Record<string, CmsPageData>;
  currentPageId: string;
  currentPageData: CmsPageData | null;
  settings: CmsBackendSettings;
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  backendConnected: boolean;
  currentLang: string;
  setCurrentLang: (lang: string) => void;
  getText: (sectionKey: string, fieldKey: string, fallback?: string, lang?: string) => string;
  setIsEditing: (val: boolean) => void;
  setSelectedBlockId: (id: string | null) => void;
  setCurrentPageId: (pageId: string) => void;
  updateSectionField: (sectionKey: string, fieldKey: string, value: unknown) => void;
  updateElementStyle: (sectionKey: string, elementKey: string, patch: Record<string, unknown>) => Record<string, unknown>;
  updateSectionFieldLocalized: (sectionKey: string, fieldKey: string, value: unknown, lang?: string, isManual?: boolean) => void;
  getFieldTranslation: (sectionKey: string, fieldKey: string, lang?: string) => CmsFieldTranslation;
  autoTranslateField: (sectionKey: string, fieldKey: string, targetLangs?: string[]) => Promise<boolean>;
  autoTranslateSection: (sectionKey: string, targetLangs?: string[]) => Promise<boolean>;
  updateNestedField: (path: string[], value: unknown) => void;
  updateSectionOrder: (newOrder: string[]) => void;
  toggleSectionVisibility: (sectionKey: string) => void;
  saveCurrentPage: (
    pageOverride?: CmsPageData,
    saveMode?: 'manual' | 'auto',
    replaceVersionId?: string
  ) => Promise<boolean>;
  historyReplacePrompt: {
    pageId: string;
    versions: Array<{
      id: string;
      createdAt: string;
      author: string;
      type: 'manual' | 'auto';
      summary?: string[];
    }>;
  } | null;
  resolveHistoryReplace: (replaceVersionId: string | null) => Promise<boolean>;
  applyRestoredPage: (pageId: string, pageData: CmsPageData) => void;
  restorePageFromServer: () => Promise<boolean>;
  uploadMedia: (file: File) => Promise<string>;
  exportPagesJson: () => string;
  importPagesJson: (json: string) => boolean;
  resetPageToDefault: (pageId: string) => Promise<void>;
  updateSettings: (newSettings: Partial<CmsBackendSettings>) => void;
  saveSettings: (override?: Partial<CmsBackendSettings>) => Promise<boolean>;
}

const CmsContext = createContext<CmsContextType | null>(null);

function settingsWithLocal(initial?: CmsBackendSettings): CmsBackendSettings {
  if (initial) {
    return { ...DEFAULT_CMS_SETTINGS, ...initial };
  }
  return { ...DEFAULT_CMS_SETTINGS, ...(loadLocalSettings() || {}) };
}

export const CmsProvider: React.FC<{
  children: React.ReactNode;
  initialPages?: Record<string, CmsPageData>;
  initialSettings?: CmsBackendSettings;
}> = ({ children, initialPages, initialSettings }) => {
  // isAdmin = décision serveur UNIQUEMENT (GET /api/site-web/status, protégé par requireAdmin).
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [adminChecked, setAdminChecked] = useState<boolean>(false);
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [currentPageId, setCurrentPageId] = useState<string>('home');
  const [pages, setPages] = useState<Record<string, CmsPageData>>(() => pagesWithLocal(initialPages));
  // Miroir synchrone de `pages`. Indispensable : une édition inline appelle
  // `updateSectionField()` puis `saveCurrentPage()` dans le même tick. Le
  // `setState` est asynchrone, donc `saveCurrentPage()` lirait sinon un état
  // périmé et n'enverrait pas la valeur réellement modifiée au serveur.
  const pagesRef = useRef<Record<string, CmsPageData>>(pages);
  pagesRef.current = pages;
  // Horodatages serveur acceptés par page : toute réponse réseau plus ancienne
  // ne doit jamais écraser une version plus récente déjà connue (anti-flash).
  const serverAckRef = useRef<Record<string, string>>({});
  const fetchSeqRef = useRef(0);
  const pageWriteSeqRef = useRef<Record<string, number>>({});

  /**
   * Applique une mutation de pages de façon synchrone : le miroir `pagesRef`
   * est écrit immédiatement (pour qu'un `saveCurrentPage()` appelé dans le même
   * tick envoie la bonne valeur), puis l'état React et le cache localStorage.
   * `localStorage` reste un cache de premier paint, jamais la source de vérité :
   * la persistance réelle est le PUT vers /api/site-web/pages/[pageId].
   */
  const isRemoteSyncRef = useRef(false);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const windowIdRef = useRef<string>(
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  );

  const commitPages = useCallback(
    (updater: (prev: Record<string, CmsPageData>) => Record<string, CmsPageData>) => {
      const next = updater(pagesRef.current);
      pagesRef.current = next;
      setPages(next);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore quota
      }
      if (!isRemoteSyncRef.current && channelRef.current) {
        try {
          channelRef.current.postMessage({
            type: 'PAGES_SYNC',
            sourceId: windowIdRef.current,
            pages: next,
          });
        } catch {
          // ignore clone errors
        }
      }
      return next;
    },
    []
  );
  const [currentLang, setCurrentLangState] = useState<string>('fr');
  const [settings, setSettings] = useState<CmsBackendSettings>(() => settingsWithLocal(initialSettings));
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [backendConnected, setBackendConnected] = useState<boolean>(false);
  const [historyReplaceState, setHistoryReplaceState] = useState<{
    pageId: string;
    pageData: CmsPageData;
    saveMode: 'manual' | 'auto';
    versions: Array<{
      id: string;
      createdAt: string;
      author: string;
      type: 'manual' | 'auto';
      summary?: string[];
    }>;
    resolver: (ok: boolean) => void;
  } | null>(null);

  const setCurrentLang = useCallback((l: string) => {
    setCurrentLangState(normalizeLang(l));
  }, []);

  // 1. Vérifie la session admin côté serveur (source de vérité unique).
  useEffect(() => {
    let mounted = true;
    async function checkAdmin() {
      try {
        const res = await fetch('/api/site-web/status');
        if (res.ok) {
          const data = await res.json();
          if (mounted && data?.isAdmin) {
            setIsAdmin(true);
          }
        }
      } catch (err) {
        console.warn('[CMS] Status check failed (treating as public):', err);
      } finally {
        if (mounted) setAdminChecked(true);
      }
    }
    checkAdmin();
    return () => {
      mounted = false;
    };
  }, []);

  // Synchronisation temps réel parent <-> iframe de prévisualisation responsive
  const isEditingRef = useRef(isEditing);
  isEditingRef.current = isEditing;

  useEffect(() => {
    if (!isAdmin && isEditing) {
      setIsEditing(false);
    }
  }, [isAdmin, isEditing]);

  const setIsEditingSynced = useCallback((next: boolean) => {
    if (next && !isAdmin) return;
    setIsEditing(next);
    if (channelRef.current) {
      try {
        channelRef.current.postMessage({
          type: 'EDITING_SYNC',
          sourceId: windowIdRef.current,
          isEditing: next,
        });
      } catch {
        // ignore
      }
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin || typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel('pixiatech-cms-preview');
    channelRef.current = ch;

    const onMessage = (ev: MessageEvent) => {
      const msg = ev.data;
      if (!msg || msg.sourceId === windowIdRef.current) return;

      if (msg.type === 'HELLO' && !isInsideCmsPreviewIframe()) {
        ch.postMessage({
          type: 'FULL_SYNC',
          sourceId: windowIdRef.current,
          pages: pagesRef.current,
          isEditing: isEditingRef.current,
          viewportMode: viewportModeStore.get(),
        });
      } else if (msg.type === 'FULL_SYNC' && isInsideCmsPreviewIframe()) {
        isRemoteSyncRef.current = true;
        try {
          if (msg.pages) {
            commitPages(() => msg.pages as Record<string, CmsPageData>);
          }
          if (typeof msg.isEditing === 'boolean') {
            setIsEditing(msg.isEditing);
          }
          if (msg.viewportMode) {
            viewportModeStore.set(msg.viewportMode as CmsViewportMode);
          }
        } finally {
          isRemoteSyncRef.current = false;
        }
      } else if (msg.type === 'PAGES_SYNC' && msg.pages) {
        isRemoteSyncRef.current = true;
        try {
          commitPages(() => msg.pages as Record<string, CmsPageData>);
        } finally {
          isRemoteSyncRef.current = false;
        }
      } else if (msg.type === 'EDITING_SYNC' && typeof msg.isEditing === 'boolean') {
        setIsEditing(msg.isEditing);
      } else if (msg.type === 'VIEWPORT_SYNC' && msg.mode) {
        viewportModeStore.set(msg.mode as CmsViewportMode);
      } else if (msg.type === 'SAVE_STATUS_SYNC' && msg.saveStatus) {
        setSaveStatus(msg.saveStatus);
      }
    };

    ch.addEventListener('message', onMessage);

    const unsubViewport = !isInsideCmsPreviewIframe()
      ? viewportModeStore.subscribe(() => {
          ch.postMessage({
            type: 'VIEWPORT_SYNC',
            sourceId: windowIdRef.current,
            mode: viewportModeStore.get(),
          });
        })
      : undefined;

    if (isInsideCmsPreviewIframe()) {
      ch.postMessage({ type: 'HELLO', sourceId: windowIdRef.current });
    }

    return () => {
      unsubViewport?.();
      ch.removeEventListener('message', onMessage);
      ch.close();
      if (channelRef.current === ch) channelRef.current = null;
    };
  }, [isAdmin, commitPages]);

  // 2. Charge les données CMS (public) — le serveur est la source de vérité.
  //    localStorage n'est utilisé qu'en dernier recours quand le serveur est
  //    indisponible, jamais pour écraser des données serveur fraîches.
  useEffect(() => {
    let mounted = true;
    async function loadData() {
      let serverSucceeded = false;
      try {
        const reqSeq = ++fetchSeqRef.current;
        const res = await fetch('/api/site-web/pages', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data?.pages && typeof data.pages === 'object' && mounted) {
            serverSucceeded = true;
            commitPages((prev) => {
              const next: Record<string, CmsPageData> = { ...prev };
              const incoming = data.pages as Record<string, CmsPageData>;
              for (const id of Object.keys(incoming)) {
                if ((pageWriteSeqRef.current[id] || 0) > reqSeq) continue;
                const inc = incoming[id];
                const ack = serverAckRef.current[id];
                if (ack && inc?.updatedAt && inc.updatedAt < ack) continue;
                // Préserve une modification locale non encore sauvegardée :
                // si la version locale est plus récente que la version serveur,
                // on la garde dans l'état et dans localStorage. L'utilisateur
                // pourra la pousser sur le serveur via le bouton Enregistrer.
                const local = prev[id];
                if (local && local.updatedAt && inc.updatedAt && local.updatedAt > inc.updatedAt) {
                  continue;
                }
                next[id] = inc;
              }
              return next;
            });
            setBackendConnected(true);
          }
          // Serveur = source de vérité pour les settings aussi
          if (mounted && data?.settings && typeof data.settings === 'object') {
            setSettings(data.settings as CmsBackendSettings);
            try {
              localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(data.settings));
            } catch {
              // ignore quota
            }
          }
        }
      } catch (err) {
        console.warn('[CMS] Pages fetch failed:', err);
      }

      // Fallback localStorage uniquement si le serveur n'a pas répondu.
      // Ne jamais écraser des données serveur déjà chargées.
      if (!serverSucceeded && mounted) {
        const local = typeof window !== 'undefined' ? loadLocalPages() : null;
        if (local) {
          commitPages((prev) => ({ ...DEFAULT_PAGES, ...prev, ...local }));
        }
      }
    }
    loadData();
    return () => {
      mounted = false;
    };
  }, []);

  // 2b. Un onglet public ouvert avant une modification ne doit pas rester sur
  //     l'ancien cache localStorage (cause du toggle « parallaxe » qui semblait
  //     sans effet alors que le serveur était déjà à true). On synchronise les
  //     onglets entre eux et on revalide depuis le serveur quand l'onglet
  //     redevient visible. Les éditions en cours ne sont jamais écrasées.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let mounted = true;

    const applyRemotePages = (raw: string | null) => {
      if (!raw || isEditing) return;
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return;
        // Ne jamais écraser une page locale par une version distante plus ancienne.
        // Comparaison sur updatedAt : seule une version plus récente remplace.
        const next: Record<string, CmsPageData> = { ...pagesRef.current };
        for (const [id, incomingPage] of Object.entries(parsed as Record<string, unknown>)) {
          const incoming = incomingPage as CmsPageData | undefined;
          if (!incoming || typeof incoming !== 'object') continue;
          const current = next[id];
          if (current && current.updatedAt && incoming.updatedAt && incoming.updatedAt < current.updatedAt) {
            continue; // la version distante est plus ancienne, on garde la locale
          }
          next[id] = incoming;
        }
        pagesRef.current = next;
        setPages(next);
      } catch {
        // ignore malformed cache
      }
    };

    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) {
        applyRemotePages(event.newValue);
        return;
      }
      if (event.key === SETTINGS_STORAGE_KEY && event.newValue && !isEditing) {
        try {
          const parsed = JSON.parse(event.newValue);
          if (parsed && typeof parsed === 'object') {
            setSettings((prev) => ({ ...DEFAULT_CMS_SETTINGS, ...prev, ...parsed }));
          }
        } catch {
          // ignore malformed cache
        }
      }
    };

    const revalidateFromServer = async () => {
      if (!mounted || isEditing || document.visibilityState !== 'visible') return;
      try {
        const res = await fetch('/api/site-web/pages', { cache: 'no-store' });
        if (!res.ok || !mounted) return;
        const data = await res.json();
        if (data?.pages && typeof data.pages === 'object') {
          commitPages((prev) => {
            const next: Record<string, CmsPageData> = { ...prev };
            const incoming = data.pages as Record<string, CmsPageData>;
            for (const id of Object.keys(incoming)) {
              const inc = incoming[id];
              const ack = serverAckRef.current[id];
              if (ack && inc?.updatedAt && inc.updatedAt < ack) continue;
              next[id] = inc;
            }
            return next;
          });
        }
        if (data?.settings && typeof data.settings === 'object') {
          setSettings(data.settings as CmsBackendSettings);
          try {
            localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(data.settings));
          } catch {
            // ignore quota
          }
        }
      } catch {
        // Silencieux : le cache local reste utilisable hors ligne.
      }
    };

    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', revalidateFromServer);
    document.addEventListener('visibilitychange', revalidateFromServer);
    return () => {
      mounted = false;
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', revalidateFromServer);
      document.removeEventListener('visibilitychange', revalidateFromServer);
    };
  }, [commitPages, isEditing]);

  // 3. Re-fetch la page courante depuis le serveur à chaque changement de currentPageId.
  //    Garantit que toute modification réseau/serveur est immédiatement injectée dans l'état et le localStorage.
  useEffect(() => {
    if (!currentPageId) return;
    let mounted = true;
    async function refreshCurrentPage() {
      try {
        const reqSeq = ++fetchSeqRef.current;
        const res = await fetch(`/api/site-web/pages/${currentPageId}`, {
          cache: 'no-store',
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.page && mounted) {
            const incomingPage = data.page as CmsPageData;
            const ack = serverAckRef.current[currentPageId];
            const isStaleSeq = (pageWriteSeqRef.current[currentPageId] || 0) > reqSeq;
            const isStale = isStaleSeq || (ack && incomingPage.updatedAt && incomingPage.updatedAt < ack);
            if (!isStale) {
              commitPages((prev) => ({ ...prev, [currentPageId]: incomingPage }));
              setBackendConnected(true);
            }
          }
        }
      } catch {
        // Silencieux : on garde l'état en mémoire si le réseau est indisponible.
      }
    }
    refreshCurrentPage();
    return () => {
      mounted = false;
    };
  }, [currentPageId]);

  const updateSectionFieldLocalized = useCallback(
    (sectionKey: string, fieldKey: string, value: unknown, lang?: string, isManual: boolean = true) => {
      const targetLang = normalizeLang(lang || currentLang);
      commitPages((prev) => {
        const active = prev[currentPageId] || {
          id: currentPageId,
          name: currentPageId,
          slug: `/${currentPageId}`,
          updatedAt: new Date().toISOString(),
          meta: { title: 'Page PIXIATECH', description: '' },
          sections: {},
        };
        const currentSection = (active.sections?.[sectionKey] as Record<string, unknown> | undefined) || {};
        const activeDevice = viewportModeStore.get();
        let updatedSection: Record<string, unknown>;

        if (activeDevice !== 'desktop' && RESPONSIVE_SECTION_STYLE_KEYS.has(fieldKey)) {
          const prevResponsive = (currentSection._responsive as ResponsiveDeviceBag | undefined) || {};
          const prevDeviceStyles = { ...(prevResponsive[activeDevice] || {}) };
          if (value === undefined || value === null || value === '') {
            delete prevDeviceStyles[fieldKey];
          } else {
            prevDeviceStyles[fieldKey] = value;
          }
          updatedSection = {
            ...currentSection,
            _responsive: {
              ...prevResponsive,
              [activeDevice]: prevDeviceStyles,
            },
          };
          const updated: CmsPageData = {
            ...active,
            updatedAt: new Date().toISOString(),
            sections: { ...(active.sections || {}), [sectionKey]: updatedSection },
          };
          return { ...prev, [currentPageId]: updated };
        }

        const isLocalizedMedia = fieldKey === 'videoUrl';

        const isMediaField =
          !isLocalizedMedia &&
          (fieldKey.toLowerCase().includes('image') ||
          fieldKey.toLowerCase().includes('src') ||
          fieldKey.toLowerCase().includes('photo') ||
          fieldKey.toLowerCase().includes('video') ||
          fieldKey.toLowerCase().includes('bg') ||
          (typeof value === 'string' &&
            (value.startsWith('http://') ||
              value.startsWith('https://') ||
              value.startsWith('/uploads/') ||
              value.startsWith('data:image/'))));

        const isTechnicalField =
          fieldKey.toLowerCase().includes('scale') ||
          fieldKey.toLowerCase().includes('origin') ||
          fieldKey.toLowerCase().includes('shift') ||
          fieldKey.toLowerCase().includes('campos') ||
          fieldKey.toLowerCase().includes('fov') ||
          fieldKey.toLowerCase().includes('focal') ||
          fieldKey.toLowerCase().includes('pan') ||
          fieldKey.toLowerCase().includes('tilt') ||
          fieldKey.toLowerCase().includes('left') ||
          fieldKey.toLowerCase().includes('top') ||
          fieldKey.toLowerCase().includes('width') ||
          fieldKey.toLowerCase().includes('height') ||
          fieldKey.toLowerCase().includes('color') ||
          fieldKey.toLowerCase().includes('speed') ||
          fieldKey.toLowerCase().includes('posx') ||
          fieldKey.toLowerCase().includes('posy') ||
          fieldKey.toLowerCase().includes('outline') ||
          typeof value === 'number' ||
          typeof value === 'boolean' ||
          (typeof value === 'string' && !isNaN(Number(value)) && value.trim() !== '') ||
          (typeof value === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(value.trim()));

        if (isMediaField || isTechnicalField) {
          // Les images, médias et paramètres techniques (caméra, zoom, coordonnées, couleurs)
          // ne sont pas linguistiques : on écrit directement sur la clé racine pour que
          // tous les renderers et composants (ex: Showreel 3D) y accèdent instantanément.
          updatedSection = { ...currentSection, [fieldKey]: value };
        } else if (typeof value === 'string') {
          // Écrit dans la langue active, et synchronise également la clé racine si FR
          // pour rétro-compatibilité immédiate avec les composants lisant section[fieldKey].
          updatedSection = setCmsFieldTranslation(currentSection, fieldKey, targetLang, value, {
            isManual,
            forceOverwrite: isManual,
          });
          if (targetLang === 'fr' || !currentSection[fieldKey]) {
            updatedSection[fieldKey] = value;
          }
        } else {
          updatedSection = { ...currentSection, [fieldKey]: value };
        }

        const updated: CmsPageData = {
          ...active,
          updatedAt: new Date().toISOString(),
          sections: { ...(active.sections || {}), [sectionKey]: updatedSection },
        };
        return { ...prev, [currentPageId]: updated };
      });
    },
    [currentPageId, currentLang, commitPages]
  );

  const updateSectionField = useCallback(
    (sectionKey: string, fieldKey: string, value: unknown) => {
      updateSectionFieldLocalized(sectionKey, fieldKey, value, currentLang, true);
    },
    [updateSectionFieldLocalized, currentLang]
  );

  /**
   * Lecture-écriture atomique d'un style dans `sections[sectionKey]._elements[elementKey]`.
   *
   * Indispensable : la barre contextuelle et l'édition inline_write toutes les
   * deux dans le même sac. Si chacune rebuild le sac depuis `currentPageData`
   * (état au rendu), la seconde écrase la première et un style disparaît
   * silencieusement. Ici on part du miroir synchrone `pagesRef`, donc jamais
   * périmé, et le PUT qui suit porte la valeur réellement écrite.
   */
  const updateElementStyle = useCallback(
    (sectionKey: string, elementKey: string, patch: Record<string, unknown>) => {
      const active = pagesRef.current[currentPageId];
      const sections = (active?.sections || {}) as Record<string, Record<string, unknown>>;
      const section = sections[sectionKey] || {};
      const bag = (section._elements as Record<string, Record<string, unknown>>) || {};

      const currentElStyle = { ...(bag[elementKey] || {}) };
      const activeDevice = viewportModeStore.get();

      if (activeDevice === 'desktop') {
        for (const [k, v] of Object.entries(patch)) {
          if (v === undefined || v === null || v === '' || v === 'auto') {
            delete currentElStyle[k];
          } else {
            currentElStyle[k] = v;
          }
        }
      } else {
        const prevResponsive = (currentElStyle._responsive as ResponsiveDeviceBag | undefined) || {};
        const deviceStyles = { ...(prevResponsive[activeDevice] || {}) };
        let touchedDevice = false;

        for (const [k, v] of Object.entries(patch)) {
          if (SHARED_ELEMENT_CONTENT_KEYS.has(k)) {
            if (v === undefined || v === null || v === '' || v === 'auto') {
              delete currentElStyle[k];
            } else {
              currentElStyle[k] = v;
            }
          } else {
            touchedDevice = true;
            if (v === undefined || v === null || v === '' || v === 'auto') {
              delete deviceStyles[k];
            } else {
              deviceStyles[k] = v;
            }
          }
        }

        if (touchedDevice) {
          const nextResponsive: ResponsiveDeviceBag = { ...prevResponsive };
          if (Object.keys(deviceStyles).length === 0) {
            delete nextResponsive[activeDevice];
          } else {
            nextResponsive[activeDevice] = deviceStyles;
          }
          if (!nextResponsive.tablet && !nextResponsive.mobile) {
            delete currentElStyle._responsive;
          } else {
            currentElStyle._responsive = nextResponsive;
          }
        }
      }

      const next: Record<string, Record<string, unknown>> = { ...bag };
      if (Object.keys(currentElStyle).length === 0) {
        delete next[elementKey];
      } else {
        next[elementKey] = currentElStyle;
      }

      const updatedPage: CmsPageData = {
        ...(active || { id: currentPageId, name: currentPageId, slug: `/${currentPageId}` }),
        updatedAt: new Date().toISOString(),
        sections: { ...sections, [sectionKey]: { ...section, _elements: next } },
      };

      const isGlobalShared = sectionKey === 'footer' || sectionKey === 'header';
      commitPages((prev) => {
        const nextPages = { ...prev, [currentPageId]: updatedPage };
        if (isGlobalShared && currentPageId !== 'home' && nextPages['home']) {
          const homePage = nextPages['home'];
          const homeSections = (homePage.sections || {}) as Record<string, Record<string, unknown>>;
          const homeSec = homeSections[sectionKey] || {};
          nextPages['home'] = {
            ...homePage,
            updatedAt: new Date().toISOString(),
            sections: { ...homeSections, [sectionKey]: { ...homeSec, _elements: next } },
          };
        }
        return nextPages;
      });
      return next[elementKey] || {};
    },
    [currentPageId, commitPages]
  );

  const getFieldTranslation = useCallback(
    (sectionKey: string, fieldKey: string, lang?: string): CmsFieldTranslation => {
      const targetLang = normalizeLang(lang || currentLang);
      const active = pages[currentPageId];
      const section = active?.sections?.[sectionKey] as Record<string, unknown> | undefined;
      return getCmsFieldTranslation(section, fieldKey, targetLang);
    },
    [pages, currentPageId, currentLang]
  );

  const getText = useCallback(
    (sectionKey: string, fieldKey: string, fallback?: string, lang?: string): string => {
      const targetLang = normalizeLang(lang || currentLang);
      const active = pages[currentPageId];
      const section = active?.sections?.[sectionKey] as Record<string, unknown> | undefined;
      return getCmsText(section, fieldKey, targetLang, fallback);
    },
    [pages, currentPageId, currentLang]
  );

  const autoTranslateField = useCallback(
    async (sectionKey: string, fieldKey: string, targetLangs?: string[]): Promise<boolean> => {
      const active = pagesRef.current[currentPageId];
      const section = active?.sections?.[sectionKey] as Record<string, unknown> | undefined;
      const sourceTrans = getCmsFieldTranslation(section, fieldKey, CMS_SOURCE_LANG);
      const sourceText = sourceTrans.value;
      if (!sourceText || sourceText.trim() === '') return false;

      const allTargets = targetLangs || CMS_LANGUAGES.filter((l) => !l.isSource).map((l) => l.code);
      const targetsToTranslate = allTargets.filter((l) => {
        const trans = getCmsFieldTranslation(section, fieldKey, l);
        if (trans.status === 'manual' && (!targetLangs || targetLangs.length > 1)) {
          return false;
        }
        return true;
      });

      if (targetsToTranslate.length === 0) return true;

      try {
        const res = await fetch('/api/site-web/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: sourceText,
            from: CMS_SOURCE_LANG,
            targets: targetsToTranslate,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.translations && typeof data.translations === 'object') {
            commitPages((prev) => {
              const activePage = prev[currentPageId];
              if (!activePage) return prev;
              let currentSec = (activePage.sections?.[sectionKey] as Record<string, unknown>) || {};
              for (const [l, val] of Object.entries(data.translations as Record<string, string>)) {
                currentSec = setCmsFieldTranslation(currentSec, fieldKey, l, val, {
                  isManual: false,
                  sourceText,
                  forceOverwrite: targetLangs && targetLangs.length === 1,
                });
              }
              const updatedPage: CmsPageData = {
                ...activePage,
                updatedAt: new Date().toISOString(),
                sections: { ...(activePage.sections || {}), [sectionKey]: currentSec },
              };
              return { ...prev, [currentPageId]: updatedPage };
            });
            return true;
          }
        }
        return false;
      } catch (err) {
        console.error('[CMS] autoTranslateField error:', err);
        return false;
      }
    },
    [pages, currentPageId, commitPages]
  );

  const autoTranslateSection = useCallback(
    async (sectionKey: string, targetLangs?: string[]): Promise<boolean> => {
      const active = pagesRef.current[currentPageId];
      const section = active?.sections?.[sectionKey] as Record<string, unknown> | undefined;
      if (!section) return false;

      const ignorable = new Set([
        'image',
        'heroImage',
        'primaryImage',
        'billboardImage',
        'layout',
        'paddingTop',
        'paddingBottom',
        'paddingLeft',
        'paddingRight',
        'minHeight',
        'visible',
        'heroBgColor',
        'accentColor',
        'textColor',
        '_i18n',
      ]);
      const textFields: Record<string, string> = {};
      for (const [k, v] of Object.entries(section)) {
        if (
          !ignorable.has(k) &&
          typeof v === 'string' &&
          v.trim().length > 0 &&
          !v.startsWith('http') &&
          !v.endsWith('.jpg') &&
          !v.endsWith('.png') &&
          !v.endsWith('.webp')
        ) {
          const sourceTrans = getCmsFieldTranslation(section, k, CMS_SOURCE_LANG);
          if (sourceTrans.value) {
            textFields[k] = sourceTrans.value;
          }
        }
      }

      if (Object.keys(textFields).length === 0) return true;
      const targets = targetLangs || CMS_LANGUAGES.filter((l) => !l.isSource).map((l) => l.code);

      try {
        const res = await fetch('/api/site-web/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fields: textFields,
            from: CMS_SOURCE_LANG,
            targets,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.translations) {
            commitPages((prev) => {
              const activePage = prev[currentPageId];
              if (!activePage) return prev;
              let currentSec = (activePage.sections?.[sectionKey] as Record<string, unknown>) || {};
              for (const [fieldKey, langMap] of Object.entries(
                data.translations as Record<string, Record<string, string>>
              )) {
                for (const [l, val] of Object.entries(langMap)) {
                  currentSec = setCmsFieldTranslation(currentSec, fieldKey, l, val, {
                    isManual: false,
                    sourceText: textFields[fieldKey],
                  });
                }
              }
              const updatedPage: CmsPageData = {
                ...activePage,
                updatedAt: new Date().toISOString(),
                sections: { ...(activePage.sections || {}), [sectionKey]: currentSec },
              };
              return { ...prev, [currentPageId]: updatedPage };
            });
            return true;
          }
        }
        return false;
      } catch (err) {
        console.error('[CMS] autoTranslateSection error:', err);
        return false;
      }
    },
    [currentPageId, commitPages]
  );

  const updateSectionOrder = useCallback(
    (newOrder: string[]) => {
      commitPages((prev) => {
        const active = prev[currentPageId] || {
          id: currentPageId,
          name: currentPageId,
          slug: `/${currentPageId}`,
          updatedAt: new Date().toISOString(),
          meta: { title: 'Page PIXIATECH', description: '' },
          sections: {},
        };
        const updated: CmsPageData = {
          ...active,
          updatedAt: new Date().toISOString(),
          sectionOrder: newOrder,
        };
        return { ...prev, [currentPageId]: updated };
      });
    },
    [currentPageId, commitPages]
  );

  const toggleSectionVisibility = useCallback(
    (sectionKey: string) => {
      commitPages((prev) => {
        const active = prev[currentPageId] || {
          id: currentPageId,
          name: currentPageId,
          slug: `/${currentPageId}`,
          updatedAt: new Date().toISOString(),
          meta: { title: 'Page PIXIATECH', description: '' },
          sections: {},
        };
        const section = ((active.sections || {})[sectionKey] as Record<string, unknown> | undefined) || {};
        const currentVis = section.visible !== false && (section.layout as { visible?: boolean } | undefined)?.visible !== false;
        const newVis = !currentVis;
        const updatedSection = {
          ...section,
          visible: newVis,
          layout: {
            ...((section.layout as Record<string, unknown> | undefined) || {}),
            visible: newVis,
          },
        };
        const updated: CmsPageData = {
          ...active,
          updatedAt: new Date().toISOString(),
          sections: { ...(active.sections || {}), [sectionKey]: updatedSection },
        };
        return { ...prev, [currentPageId]: updated };
      });
    },
    [currentPageId, commitPages]
  );

  const updateNestedField = useCallback(
    (path: string[], value: unknown) => {
      if (path.length === 0) return;
      commitPages((prev) => {
        const active = prev[currentPageId] || {
          id: currentPageId,
          name: currentPageId,
          slug: `/${currentPageId}`,
          updatedAt: new Date().toISOString(),
          meta: { title: 'Page PIXIATECH', description: '' },
          sections: {},
        };
        const sections = JSON.parse(JSON.stringify(active.sections || {})) as Record<string, unknown>;
        let cursor: Record<string, unknown> = sections;
        for (let i = 0; i < path.length - 1; i++) {
          const key = path[i];
          if (!cursor[key] || typeof cursor[key] !== 'object') cursor[key] = {};
          cursor = cursor[key] as Record<string, unknown>;
        }
        cursor[path[path.length - 1]] = value;
        const updated: CmsPageData = { ...active, updatedAt: new Date().toISOString(), sections };
        return { ...prev, [currentPageId]: updated };
      });
    },
    [currentPageId, commitPages]
  );

  const saveCurrentPage = async (
    pageOverride?: CmsPageData,
    saveMode: 'manual' | 'auto' = 'manual',
    replaceVersionId?: string
  ): Promise<boolean> => {
    if (!isAdmin) return false;
    // Le miroir synchrone garantit qu'on envoie la page réellement modifiée,
    // y compris quand l'appel vient d'`updateSectionField()` dans le même tick.
    const activePage = pageOverride ?? pagesRef.current[currentPageId];
    if (!activePage) {
      setSaveStatus('error');
      setTimeout(() => setSaveStatus('idle'), 4000);
      return false;
    }
    const targetPageId = pageOverride?.id || currentPageId;
    setSaveStatus('saving');
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000);
    try {
      const qs = new URLSearchParams({ mode: saveMode });
      if (replaceVersionId) qs.set('replaceVersionId', replaceVersionId);
      const res = await fetch(`/api/site-web/pages/${targetPageId}?${qs.toString()}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(activePage),
        signal: controller.signal,
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.page) {
          pageWriteSeqRef.current[targetPageId] = ++fetchSeqRef.current;
          serverAckRef.current[targetPageId] = data.page.updatedAt || new Date().toISOString();
          commitPages((prev) => ({ ...prev, [targetPageId]: data.page }));
          setSaveStatus('saved');
          setBackendConnected(true);
          setTimeout(() => setSaveStatus('idle'), 3000);
          return true;
        }
        // Le serveur a répondu 200 mais sans page confirmée : ce n'est pas
        // une sauvegarde réussie. On ne confirme jamais une persistance
        // dont on n'a pas la preuve effective.
        console.error('[CMS] Save succeeded but no page returned by server');
        setSaveStatus('error');
        setTimeout(() => setSaveStatus('idle'), 4000);
        return false;
      }
      const errData = await res.json().catch(() => null);
      if (res.status === 409 && errData?.code === 'HISTORY_FULL' && Array.isArray(errData?.versions)) {
        setSaveStatus('idle');
        return await new Promise<boolean>((resolve) => {
          setHistoryReplaceState({
            pageId: targetPageId,
            pageData: activePage,
            saveMode,
            versions: errData.versions,
            resolver: resolve,
          });
        });
      }
      console.error('[CMS] Save failed status:', res.status, errData);
      setSaveStatus('error');
      setTimeout(() => setSaveStatus('idle'), 4000);
      return false;
    } catch (err) {
      console.warn('[CMS] Save failed:', err);
      setSaveStatus('error');
      setTimeout(() => setSaveStatus('idle'), 4000);
      return false;
    } finally {
      clearTimeout(timeoutId);
    }
  };

  const resolveHistoryReplace = async (replaceVersionId: string | null): Promise<boolean> => {
    const pending = historyReplaceState;
    if (!pending) return false;
    setHistoryReplaceState(null);
    if (!replaceVersionId) {
      pending.resolver(false);
      return false;
    }
    const ok = await saveCurrentPage(pending.pageData, pending.saveMode, replaceVersionId);
    pending.resolver(ok);
    return ok;
  };

  /**
   * Restaure la page depuis la DERNIÈRE VERSION ENREGISTRÉE CÔTÉ SERVEUR.
   *
   * Ce n'est pas un reset : aucune écriture n'est envoyée. On relit le fichier
   * JSON via GET `no-store` et on remplace l'état local par cette version.
   * `localStorage` et l'état React courant sont donc ignorés — le serveur est
   * la seule source de vérité.
   */
  const restorePageFromServer = async (): Promise<boolean> => {
    if (!currentPageId) return false;
    try {
      const res = await fetch(`/api/site-web/pages/${currentPageId}`, { cache: 'no-store' });
      if (!res.ok) {
        setSaveStatus('error');
        setTimeout(() => setSaveStatus('idle'), 4000);
        return false;
      }
      const data = await res.json();
      if (!data?.page) {
        setSaveStatus('error');
        setTimeout(() => setSaveStatus('idle'), 4000);
        return false;
      }
      const restoredPage = data.page as CmsPageData;
      const ack = serverAckRef.current[currentPageId];
      const isStale = ack && restoredPage.updatedAt && restoredPage.updatedAt < ack;
      if (isStale) {
        setSaveStatus('error');
        setTimeout(() => setSaveStatus('idle'), 4000);
        return false;
      }
      serverAckRef.current[currentPageId] = restoredPage.updatedAt || new Date().toISOString();
      commitPages((prev) => ({ ...prev, [currentPageId]: restoredPage }));
      setBackendConnected(true);
      setSaveStatus('idle');
      return true;
    } catch (err) {
      console.warn('[CMS] Restore failed:', err);
      setSaveStatus('error');
      setTimeout(() => setSaveStatus('idle'), 4000);
      return false;
    }
  };

  const saveSettings = async (override?: Partial<CmsBackendSettings>): Promise<boolean> => {
    if (!isAdmin) return false;
    try {
      const payload = override ? { ...settings, ...override } : settings;
      const res = await fetch('/api/site-web/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.settings) {
          setSettings(data.settings);
          try {
            localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(data.settings));
          } catch {}
        }
        return true;
      }
      return false;
    } catch (err) {
      console.warn('[CMS] Settings save failed:', err);
      return false;
    }
  };

  const uploadMedia = async (file: File): Promise<string> => {
    // Si c'est une vidéo, téléverser via l'API dédiée multipart /api/site-web/upload-video
    if (file.type.startsWith('video/') || /\.(mp4|webm|mov|avi)$/i.test(file.name)) {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/site-web/upload-video', {
        method: 'POST',
        body: formData,
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.message || 'Échec du téléversement de la vidéo.');
      }
      const data = await res.json();
      if (data.url) return data.url;
      throw new Error('Réponse invalide du serveur pour la vidéo.');
    }

    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = async () => {
        const base64 = reader.result as string;
        try {
          const res = await fetch('/api/site-web/upload', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ image: base64, filename: file.name }),
          });
          if (res.ok) {
            const data = await res.json();
            resolve(data.url || base64);
            return;
          }
        } catch (err) {
          console.warn('[CMS] Upload failed, falling back to data URL:', err);
        }
        resolve(base64);
      };
      reader.onerror = (err) => reject(err);
      reader.readAsDataURL(file);
    });
  };

  const exportPagesJson = (): string => {
    return JSON.stringify(
      {
        backend: 'Pixel Tech Web',
        version: '3.0.0',
        exportedAt: new Date().toISOString(),
        settings,
        pages,
      },
      null,
      2
    );
  };

  const importPagesJson = (jsonStr: string): boolean => {
    try {
      const parsed = JSON.parse(jsonStr);
      if (parsed.pages) {
        commitPages(() => parsed.pages);
      }
      if (parsed.settings) {
        setSettings(parsed.settings);
      }
      return true;
    } catch (err) {
      console.error('[CMS] Invalid JSON import:', err);
      return false;
    }
  };

  const resetPageToDefault = async (pageId: string): Promise<void> => {
    try {
      const res = await fetch(`/api/site-web/pages/${pageId}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data?.page) {
          commitPages((prev) => ({ ...prev, [pageId]: data.page }));
        }
      }
    } catch (err) {
      console.error('[CMS] Reset error:', err);
    }
  };

  const updateSettings = (newSettings: Partial<CmsBackendSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...newSettings };
      try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore quota
      }
      return next;
    });
  };

  const currentPageData = pages[currentPageId] || null;

  return (
    <CmsContext.Provider
      value={{
        isAdmin,
        adminChecked,
        isEditing,
        selectedBlockId,
        pages,
        currentPageId,
        currentPageData,
        settings,
        saveStatus,
        backendConnected,
        currentLang,
        setCurrentLang,
        getText,
        setIsEditing: setIsEditingSynced,
        setSelectedBlockId,
        setCurrentPageId,
        updateSectionField,
        updateElementStyle,
        updateSectionFieldLocalized,
        getFieldTranslation,
        autoTranslateField,
        autoTranslateSection,
        updateNestedField,
        updateSectionOrder,
        toggleSectionVisibility,
        saveCurrentPage,
        historyReplacePrompt: historyReplaceState
          ? { pageId: historyReplaceState.pageId, versions: historyReplaceState.versions }
          : null,
        resolveHistoryReplace,
        applyRestoredPage: (pageId: string, pageData: CmsPageData) => {
          commitPages((prev) => ({ ...prev, [pageId]: pageData }));
        },
        restorePageFromServer,
        uploadMedia,
        exportPagesJson,
        importPagesJson,
        resetPageToDefault,
        updateSettings,
        saveSettings,
      }}
    >
      {children}
    </CmsContext.Provider>
  );
};

export const useCms = (): CmsContextType => {
  const context = useContext(CmsContext);
  if (!context) {
    throw new Error('useCms must be used within a CmsProvider');
  }
  return context;
};
