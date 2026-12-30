'use client';

import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  BellRing,
  BookOpen,
  Building2,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  Download,
  Eye,
  Globe,
  HelpCircle,
  Lock,
  Mail,
  MailWarning,
  MapPin,
  MessageSquare,
  Minus,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Smartphone,
  TrendingUp,
  UserCheck,
  Zap,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode} from 'react';
import {
  DEFAULT_SETTINGS,
  NOTIFICATION_CHANNEL_LABELS,
  type CalendarMode,
  type NotificationChannel,
  type NotificationEventType,
  type PixiaTechSettings,
} from '@/lib/estimation-new/types/estimation';
import {useAppLang} from '@/lib/estimation-new/contexts/AppLanguageContext';
import {
  detectBrowserLabel,
  getDevicePlatform,
  isIosDevice,
  isStandalonePwa,
  registerUserDeviceStub,
} from '@/lib/estimation-new/shared/notificationDevices';
import {AlertesAccordionPanel} from './AlertesAccordionPanel';
import {EmailTemplatesPanel} from './EmailTemplatesPanel';
import {OptionHelpTip, SectionHelpButton} from './HelpTooltip';
import {
  fetchArrivalIssueSettingsFromServer,
  fetchPartnerLanguagesFromServer,
  getActiveSessionToken,
  saveArrivalIssueSettingsOnServer,
  savePartnerLanguageOnServer,
} from '@/lib/estimation-new/utils/permissionsApi';
import {SUPPLIERS} from '@/lib/estimation-new/catalog';
import {FORWARDERS} from '@/lib/estimation-new/shared/forwarders';
import {
  DEFAULT_PARTNER_ACCOUNT_LANGUAGES,
  PARTNER_LANGUAGES,
  normalizePartnerLanguage,
  type PartnerLanguageCode,
} from '@/lib/estimation-new/shared/partnerI18n';
import {
  NOTIFICATION_VARIABLES,
  getAllNotificationEvents,
  getChannelsForEvent,
  getDefaultTemplateForEvent,
  getResolvedTemplate,
  renderTemplateWithSample,
} from '@/lib/estimation-new/utils/notificationTemplates';
import {
  DEFAULT_MARGIN_RISK_SETTINGS,
  normalizeMarginRiskSettings,
  type MarginRiskSettings,
} from '@/lib/estimation-new/shared/margins';
import {
  SHAREABLE_SECTIONS,
  clonePermissions,
  countEnabledSections,
  createEmptyPermissions,
  type DefaultSharePermissionsConfig,
  type RecipientPermissions,
  type ShareableSectionKey,
} from '@/lib/estimation-new/shared/permissions';
import {SlideOver} from './SlideOver';

interface SettingsDrawerProps {
  open: boolean;
  settings: PixiaTechSettings;
  eligibleExpiredCount: number;
  eligibleBalanceReminderCount: number;
  defaultPermissions?: DefaultSharePermissionsConfig;
  isSavingDefaults?: boolean;
  onSaveDefaultPermissions?: (next: {
    applyToAll: boolean;
    supplier: RecipientPermissions;
    forwarder: RecipientPermissions;
  }) => Promise<void>;
  onClose: () => void;
  onChange: (next: PixiaTechSettings) => void;
  onRunExpirationJob: () => void;
  onSendBalanceReminders: () => void;
  partnerLanguages?: Record<string, PartnerLanguageCode>;
  onPartnerLanguageChange?: (accountId: string, language: PartnerLanguageCode) => void;
  onOpenHelpGuide?: () => void;
}

type SettingsTabId = 'general' | 'permissions' | 'access' | 'actions' | 'notifications';

const SETTINGS_TABS: readonly {
  id: SettingsTabId;
  label: string;
  icon: ComponentType<{className?: string}>;
}[] = [
  {id: 'general', label: 'Général', icon: SlidersHorizontal},
  {id: 'permissions', label: 'Permissions', icon: Lock},
  {id: 'access', label: 'Accès', icon: Shield},
  {id: 'actions', label: 'Actions', icon: Zap},
  {id: 'notifications', label: 'Alertes', icon: BellRing},
];

const ALL_CHANNELS: NotificationChannel[] = ['email', 'sms', 'app'];

const CHANNEL_ICONS: Record<NotificationChannel, ComponentType<{className?: string}>> = {
  email: Mail,
  sms: MessageSquare,
  app: Bell,
};

function ToggleSwitch({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-[22px] w-10 shrink-0 cursor-pointer items-center rounded-full border transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--panel-top)] ${
        checked
          ? 'border-transparent bg-[var(--accent)] shadow-[0_0_12px_-2px_color-mix(in_srgb,var(--accent)_55%,transparent)]'
          : 'border-[var(--line-strong)] bg-slate-900/[0.09] dark:bg-white/[0.11]'
      }`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${
          checked ? 'translate-x-[20px] dark:bg-[#0b0d14]' : 'translate-x-[2px]'
        }`}
      />
    </button>
  );
}

function SectionHeading({
  icon: Icon,
  title,
  description,
  trailing,
}: {
  icon: ComponentType<{className?: string}>;
  title: string;
  description?: string;
  trailing?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--accent)]/[0.09] text-[var(--accent)] dark:bg-[var(--accent)]/[0.13]">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className="text-[13.5px] font-semibold tracking-[-0.01em] text-[var(--ink)]">
            {title}
          </h3>
          {description && (
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-[var(--muted)]">
              {description}
            </p>
          )}
        </div>
      </div>
      {trailing && <div className="shrink-0">{trailing}</div>}
    </div>
  );
}

function DaysInput({
  id,
  label,
  hint,
  min,
  max,
  value,
  fallback,
  helpKey,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  min: number;
  max: number;
  value: number;
  fallback: number;
  helpKey?: string;
  onChange: (next: number) => void;
}) {
  const clamp = (n: number) => Math.max(min, Math.min(max, n));
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <label
            htmlFor={id}
            className="cursor-pointer text-[12.5px] font-medium text-[var(--ink)]"
          >
            {label}
          </label>
          {helpKey && <OptionHelpTip helpKey={helpKey} />}
        </div>
        <label htmlFor={id} className="mt-0.5 block cursor-pointer text-[11px] text-[var(--muted)]">
          {hint}
        </label>
      </div>
      <div className="obs-input inline-flex h-9 shrink-0 items-center overflow-hidden rounded-xl focus-within:border-[rgba(37,99,235,0.6)] focus-within:shadow-[0_0_0_3px_rgba(37,99,235,0.14)] dark:focus-within:border-[rgba(132,169,255,0.55)] dark:focus-within:shadow-[0_0_0_3px_rgba(132,169,255,0.14)]">
        <button
          type="button"
          disabled={value <= min}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onChange(clamp(value - 1))}
          aria-label={`Diminuer ${label.toLowerCase()}`}
          className="inline-flex h-full w-8 shrink-0 items-center justify-center border-r border-[var(--line)] text-[var(--muted)] transition-colors hover:bg-slate-900/[0.05] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-35 dark:hover:bg-white/[0.06]"
        >
          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <div className="relative flex w-[62px] items-center justify-center px-1.5">
          <input
            id={id}
            type="number"
            min={min}
            max={max}
            value={value}
            onChange={(e) => {
              const parsed = Number.parseInt(e.target.value, 10);
              onChange(Number.isNaN(parsed) ? fallback : clamp(parsed));
            }}
            className="w-8 bg-transparent text-center font-mono text-xs font-semibold text-[var(--ink)] tabular-nums focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          <span aria-hidden="true" className="text-[11px] font-medium text-[var(--faint)]">
            j
          </span>
        </div>
        <button
          type="button"
          disabled={value >= max}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onChange(clamp(value + 1))}
          aria-label={`Augmenter ${label.toLowerCase()}`}
          className="inline-flex h-full w-8 shrink-0 items-center justify-center border-l border-[var(--line)] text-[var(--muted)] transition-colors hover:bg-slate-900/[0.05] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-35 dark:hover:bg-white/[0.06]"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function RuleSwitchRow({
  icon: Icon,
  title,
  description,
  checked,
  helpKey,
  onChange,
}: {
  icon: ComponentType<{className?: string}>;
  title: string;
  description: string;
  checked: boolean;
  helpKey?: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <div
      onClick={() => onChange(!checked)}
      className="group flex cursor-pointer items-start justify-between gap-4 py-4 transition-colors"
    >
      <div className="flex min-w-0 items-start gap-3">
        <span
          className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors ${
            checked
              ? 'border-[var(--accent)]/30 bg-[var(--accent)]/[0.11] text-[var(--accent)]'
              : 'border-[var(--line)] bg-slate-900/[0.025] text-[var(--muted)] group-hover:text-[var(--ink-soft)] dark:bg-white/[0.03]'
          }`}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <p className="text-[13px] font-medium text-[var(--ink)]">{title}</p>
            {helpKey && <OptionHelpTip helpKey={helpKey} />}
          </div>
          <p className="mt-0.5 text-[11.5px] leading-relaxed text-[var(--muted)]">{description}</p>
        </div>
      </div>
      <div
        className="mt-1 shrink-0"
        onClick={(e) => {
          e.stopPropagation();
        }}
      >
        <ToggleSwitch checked={checked} label={title} onChange={onChange} />
      </div>
    </div>
  );
}

function GeneralAccordionSection({
  id,
  icon: Icon,
  title,
  description,
  trailing,
  open,
  onToggle,
  children,
}: {
  id: string;
  icon: ComponentType<{className?: string}>;
  title: string;
  description: string;
  trailing?: ReactNode;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const triggerId = `settings-acc-trigger-${id}`;
  const panelId = `settings-acc-panel-${id}`;
  return (
    <section
      className={`overflow-hidden rounded-2xl border transition-colors ${
        open
          ? 'border-[var(--line-strong)] bg-slate-900/[0.015] dark:bg-white/[0.025]'
          : 'border-[var(--line)] bg-slate-900/[0.01] hover:border-[var(--line-strong)] dark:bg-white/[0.015]'
      }`}
    >
      <div className="flex items-center gap-2 px-4 py-3.5">
        <button
          id={triggerId}
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent rounded-lg"
        >
          <span
            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors ${
              open
                ? 'border-[var(--accent)]/35 bg-[var(--accent)]/[0.12] text-[var(--accent)]'
                : 'border-[var(--line)] bg-slate-900/[0.025] text-[var(--muted)] dark:bg-white/[0.03]'
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-[13px] font-semibold tracking-tight text-[var(--ink)]">{title}</h3>
            <p className="mt-0.5 line-clamp-1 text-[11.5px] text-[var(--muted)]">{description}</p>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-[var(--muted)] transition-transform duration-200 ${
              open ? 'rotate-180 text-[var(--accent)]' : ''
            }`}
            aria-hidden="true"
          />
        </button>
        {trailing && <div className="shrink-0">{trailing}</div>}
      </div>
      {open && (
        <div
          id={panelId}
          role="region"
          aria-labelledby={triggerId}
          className="space-y-4 border-t border-[var(--line)] px-4 py-4"
        >
          {children}
        </div>
      )}
    </section>
  );
}

export function SettingsDrawer({
  open,
  settings,
  eligibleExpiredCount,
  eligibleBalanceReminderCount,
  defaultPermissions,
  isSavingDefaults = false,
  onSaveDefaultPermissions,
  onClose,
  onChange,
  onRunExpirationJob,
  onSendBalanceReminders,
  partnerLanguages,
  onPartnerLanguageChange,
  onOpenHelpGuide,
}: SettingsDrawerProps) {
  const {lang, tl} = useAppLang();
  const [activeTab, setActiveTab] = useState<SettingsTabId>('general');
  const [openGeneralSections, setOpenGeneralSections] = useState<Set<string>>(
    () => new Set(['warehouse']),
  );
  const toggleGeneralSection = (sectionId: string) => {
    setOpenGeneralSections((prev) => {
      const next = new Set(prev);
      if (next.has(sectionId)) next.delete(sectionId);
      else next.add(sectionId);
      return next;
    });
  };
  const [draftSupPerms, setDraftSupPerms] = useState<RecipientPermissions>(() =>
    clonePermissions(defaultPermissions?.supplier),
  );
  const [draftFwdPerms, setDraftFwdPerms] = useState<RecipientPermissions>(() =>
    clonePermissions(defaultPermissions?.forwarder),
  );
  const [permSaveError, setPermSaveError] = useState<string | null>(null);
  const [permSavedFlash, setPermSavedFlash] = useState(false);

  const [arrivalIssueCfg, setArrivalIssueCfg] = useState<{
    reorderEnabled: boolean;
    refundEnabled: boolean;
  }>({reorderEnabled: true, refundEnabled: true});
  const [arrivalIssueSaving, setArrivalIssueSaving] = useState(false);
  const [arrivalIssueMsg, setArrivalIssueMsg] = useState<string | null>(null);
  const [localPartnerLangs, setLocalPartnerLangs] = useState<Record<string, PartnerLanguageCode>>({
    ...DEFAULT_PARTNER_ACCOUNT_LANGUAGES,
  });
  const [partnerLangSavingId, setPartnerLangSavingId] = useState<string | null>(null);
  const [partnerLangMsg, setPartnerLangMsg] = useState<string | null>(null);

  const resolvedPartnerLangs = partnerLanguages ?? localPartnerLangs;

  const wasOpenRef = useRef(false);
  const lastSyncedUpdatedAtRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    const serverUpdatedAt = defaultPermissions?.updatedAt;
    const serverChanged = serverUpdatedAt !== lastSyncedUpdatedAtRef.current;
    wasOpenRef.current = open;

    if (!open) return;
    if (justOpened || (serverChanged && Boolean(serverUpdatedAt))) {
      setDraftSupPerms(clonePermissions(defaultPermissions?.supplier));
      setDraftFwdPerms(clonePermissions(defaultPermissions?.forwarder));
      lastSyncedUpdatedAtRef.current = serverUpdatedAt;
      setPermSaveError(null);
    }
  }, [open, defaultPermissions?.updatedAt, defaultPermissions?.supplier, defaultPermissions?.forwarder]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setArrivalIssueMsg(null);
    setPartnerLangMsg(null);
    void fetchArrivalIssueSettingsFromServer()
      .then((cfg) => {
        if (!cancelled) setArrivalIssueCfg(cfg);
      })
      .catch(() => {
        // Keep current defaults if offline/transient
      });
    void fetchPartnerLanguagesFromServer()
      .then((langs) => {
        if (cancelled) return;
        const normalized: Record<string, PartnerLanguageCode> = {
          ...DEFAULT_PARTNER_ACCOUNT_LANGUAGES,
        };
        for (const [k, v] of Object.entries(langs)) {
          normalized[k] = normalizePartnerLanguage(v);
        }
        setLocalPartnerLangs(normalized);
      })
      .catch(() => {
        // Keep defaults
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const handleToggleArrivalIssueOption = async (
    key: 'reorderEnabled' | 'refundEnabled',
    next: boolean,
  ) => {
    const prev = arrivalIssueCfg;
    const optimistic = {...arrivalIssueCfg, [key]: next};
    setArrivalIssueCfg(optimistic);
    setArrivalIssueSaving(true);
    setArrivalIssueMsg(null);
    try {
      const saved = await saveArrivalIssueSettingsOnServer(optimistic);
      setArrivalIssueCfg(saved);
      setArrivalIssueMsg('Options enregistrées.');
    } catch (err) {
      setArrivalIssueCfg(prev);
      setArrivalIssueMsg(
        err instanceof Error
          ? err.message
          : 'Impossible d’enregistrer les options de problème à l’arrivée.',
      );
    } finally {
      setArrivalIssueSaving(false);
    }
  };

  const handleSavePartnerLang = async (accountId: string, nextLang: PartnerLanguageCode) => {
    const prevLang = normalizePartnerLanguage(resolvedPartnerLangs[accountId]);
    setPartnerLangSavingId(accountId);
    setPartnerLangMsg(null);
    setLocalPartnerLangs((prev) => ({...prev, [accountId]: nextLang}));
    onPartnerLanguageChange?.(accountId, nextLang);
    try {
      const updated = await savePartnerLanguageOnServer(accountId, nextLang);
      const normalized: Record<string, PartnerLanguageCode> = {
        ...DEFAULT_PARTNER_ACCOUNT_LANGUAGES,
      };
      for (const [k, v] of Object.entries(updated)) {
        normalized[k] = normalizePartnerLanguage(v);
      }
      setLocalPartnerLangs(normalized);
      setPartnerLangMsg('Langue mise à jour.');
    } catch (err) {
      setLocalPartnerLangs((prev) => ({...prev, [accountId]: prevLang}));
      onPartnerLanguageChange?.(accountId, prevLang);
      setPartnerLangMsg(
        err instanceof Error ? err.message : 'Impossible d’enregistrer la langue du compte.',
      );
    } finally {
      setPartnerLangSavingId(null);
    }
  };

  const supDraftCount = countEnabledSections(draftSupPerms);
  const fwdDraftCount = countEnabledSections(draftFwdPerms);
  const supAllOn = supDraftCount === SHAREABLE_SECTIONS.length;
  const fwdAllOn = fwdDraftCount === SHAREABLE_SECTIONS.length;
  const permsDirty =
    JSON.stringify(draftSupPerms) !==
      JSON.stringify(clonePermissions(defaultPermissions?.supplier)) ||
    JSON.stringify(draftFwdPerms) !==
      JSON.stringify(clonePermissions(defaultPermissions?.forwarder));

  const handleSaveGlobalPerms = async () => {
    if (!onSaveDefaultPermissions || isSavingDefaults) return;
    setPermSaveError(null);
    setPermSavedFlash(false);
    try {
      await onSaveDefaultPermissions({
        applyToAll: true,
        supplier: clonePermissions(draftSupPerms),
        forwarder: clonePermissions(draftFwdPerms),
      });
      setPermSavedFlash(true);
      window.setTimeout(() => setPermSavedFlash(false), 2600);
    } catch (err) {
      setPermSaveError(
        err instanceof Error
          ? err.message
          : 'Impossible d’enregistrer les permissions par défaut.',
      );
    }
  };

  const toggleAllDraftSupplier = (next: boolean) => {
    const base = createEmptyPermissions();
    for (const s of SHAREABLE_SECTIONS) base[s.key] = next;
    setDraftSupPerms(base);
    setPermSavedFlash(false);
  };

  const toggleAllDraftForwarder = (next: boolean) => {
    const base = createEmptyPermissions();
    for (const s of SHAREABLE_SECTIONS) base[s.key] = next;
    setDraftFwdPerms(base);
    setPermSavedFlash(false);
  };

  const toggleDraftSection = (
    target: 'supplier' | 'forwarder',
    key: ShareableSectionKey,
    next: boolean,
  ) => {
    if (target === 'supplier') {
      setDraftSupPerms((prev) => ({...prev, [key]: next}));
    } else {
      setDraftFwdPerms((prev) => ({...prev, [key]: next}));
    }
    setPermSavedFlash(false);
  };
  const [editingEvent, setEditingEvent] = useState<{
    id: string;
    label: string;
    isCustom: boolean;
  } | null>(null);
  const [editorChannel, setEditorChannel] = useState<NotificationChannel>('email');
  const bodyTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<{
    prompt: () => Promise<void>;
    userChoice: Promise<{outcome: 'accepted' | 'dismissed'}>;
  } | null>(null);
  const [showIosInstallGuide, setShowIosInstallGuide] = useState(false);
  const [pwaFeedback, setPwaFeedback] = useState<string | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(
        e as unknown as {
          prompt: () => Promise<void>;
          userChoice: Promise<{outcome: 'accepted' | 'dismissed'}>;
        },
      );
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallAppClick = async () => {
    setPwaFeedback(null);
    if (isStandalonePwa()) {
      setPwaFeedback('L’application est déjà installée sur cet appareil.');
      return;
    }
    if (isIosDevice()) {
      setShowIosInstallGuide(true);
      return;
    }
    if (deferredInstallPrompt) {
      await deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      setDeferredInstallPrompt(null);
      setPwaFeedback(
        choice.outcome === 'accepted'
          ? 'Installation lancée.'
          : 'Installation annulée — vous pouvez réessayer à tout moment.',
      );
      return;
    }
    setPwaFeedback(
      'Prêt pour l’installation PWA : sur Chrome/Android, le bouton lancera l’installation en un clic dès le manifest et le service worker branchés.',
    );
  };

  const handleTogglePushPref = async (enabled: boolean) => {
    setPwaFeedback(null);
    if (enabled && typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'default') {
        try {
          const result = await Notification.requestPermission();
          if (result !== 'granted') {
            setPwaFeedback('Autorisation de notifications refusée dans le navigateur.');
            patch({pushNotificationsEnabled: false});
            return;
          }
        } catch {
          // Ignore browser permission API errors in restricted iframes
        }
      } else if (Notification.permission === 'denied') {
        setPwaFeedback('Les notifications sont bloquées dans les réglages de votre navigateur.');
        patch({pushNotificationsEnabled: false});
        return;
      }
    }
    patch({pushNotificationsEnabled: enabled});
    const saved = await registerUserDeviceStub(
      {
        token: `stub-${getDevicePlatform()}-${Date.now().toString(36)}`,
        platform: getDevicePlatform(),
        browser: detectBrowserLabel(),
        enabled,
      },
      getActiveSessionToken(),
    );
    if (enabled) {
      setPwaFeedback(
        saved
          ? 'Appareil préparé pour les notifications push (prêt pour Firebase Cloud Messaging).'
          : 'Préférence enregistrée localement (prête pour Firebase Cloud Messaging).',
      );
    }
  };

  const patch = (partial: Partial<PixiaTechSettings>) => onChange({...settings, ...partial});

  const allEvents = useMemo(() => getAllNotificationEvents(settings), [settings]);
  const pendingActionsCount = eligibleExpiredCount + eligibleBalanceReminderCount;
  const activeTabIndex = SETTINGS_TABS.findIndex((tab) => tab.id === activeTab);
  const editorChannelIndex = ALL_CHANNELS.indexOf(editorChannel);

  const totalNotificationCells = allEvents.length * ALL_CHANNELS.length;
  const enabledNotificationCells = allEvents.reduce((sum, ev) => {
    const active = getChannelsForEvent(settings, ev.id, ev.isCustom);
    return sum + ALL_CHANNELS.filter((ch) => active.includes(ch)).length;
  }, 0);

  const toggleChannel = (
    eventId: string,
    isCustom: boolean,
    channel: NotificationChannel,
  ) => {
    const current = getChannelsForEvent(settings, eventId, isCustom);
    const next = current.includes(channel)
      ? current.filter((c) => c !== channel)
      : [...current, channel];
    if (isCustom) {
      onChange({
        ...settings,
        channelsByCustomEvent: {
          ...(settings.channelsByCustomEvent ?? {}),
          [eventId]: next,
        },
      });
    } else {
      onChange({
        ...settings,
        channelsByEvent: {
          ...settings.channelsByEvent,
          [eventId as NotificationEventType]: next,
        },
      });
    }
  };

  const handleCreateCustomEvent = (rawLabel: string) => {
    const label = rawLabel.trim().slice(0, 80);
    if (!label) return;
    const id = `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    onChange({
      ...settings,
      customNotificationEvents: [
        ...(settings.customNotificationEvents ?? []),
        {id, label, isCustom: true},
      ],
      channelsByCustomEvent: {
        ...(settings.channelsByCustomEvent ?? {}),
        [id]: [],
      },
    });
  };

  const handleDeleteCustomEvent = (id: string) => {
    const nextCustom = (settings.customNotificationEvents ?? []).filter((e) => e.id !== id);
    const nextChannels = {...(settings.channelsByCustomEvent ?? {})};
    delete nextChannels[id];
    const nextTemplates = {...(settings.notificationTemplates ?? {})};
    delete nextTemplates[id];
    if (editingEvent?.id === id) setEditingEvent(null);
    onChange({
      ...settings,
      customNotificationEvents: nextCustom,
      channelsByCustomEvent: nextChannels,
      notificationTemplates: nextTemplates,
    });
  };

  const updateTemplateField = (
    eventId: string,
    eventLabel: string,
    channel: NotificationChannel,
    field: 'subject' | 'title' | 'body',
    value: string,
  ) => {
    const resolved = getResolvedTemplate(settings, eventId, eventLabel, channel);
    const currentSet = settings.notificationTemplates?.[eventId] ?? {};
    const nextSet = {...currentSet};
    if (channel === 'email') {
      nextSet.email = {
        subject: field === 'subject' ? value : (resolved.subject ?? ''),
        body: field === 'body' ? value : resolved.body,
      };
    } else if (channel === 'sms') {
      nextSet.sms = {body: value};
    } else {
      nextSet.app = {
        title: field === 'title' ? value : (resolved.title ?? ''),
        body: field === 'body' ? value : resolved.body,
      };
    }
    onChange({
      ...settings,
      notificationTemplates: {
        ...(settings.notificationTemplates ?? {}),
        [eventId]: nextSet,
      },
    });
  };

  const resetTemplateChannel = (eventId: string, channel: NotificationChannel) => {
    const currentSet = {...(settings.notificationTemplates?.[eventId] ?? {})};
    delete currentSet[channel];
    const nextTemplates = {...(settings.notificationTemplates ?? {})};
    if (Object.keys(currentSet).length === 0) {
      delete nextTemplates[eventId];
    } else {
      nextTemplates[eventId] = currentSet;
    }
    onChange({...settings, notificationTemplates: nextTemplates});
  };

  const handleInsertVariable = (token: string) => {
    if (!editingEvent) return;
    const resolved = getResolvedTemplate(
      settings,
      editingEvent.id,
      editingEvent.label,
      editorChannel,
    );
    const el = bodyTextareaRef.current;
    const currentBody = resolved.body;
    if (el && typeof el.selectionStart === 'number' && typeof el.selectionEnd === 'number') {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const next = `${currentBody.slice(0, start)}${token}${currentBody.slice(end)}`;
      updateTemplateField(editingEvent.id, editingEvent.label, editorChannel, 'body', next);
      window.requestAnimationFrame(() => {
        el.focus();
        const pos = start + token.length;
        el.setSelectionRange(pos, pos);
      });
    } else {
      updateTemplateField(
        editingEvent.id,
        editingEvent.label,
        editorChannel,
        'body',
        currentBody ? `${currentBody} ${token}` : token,
      );
    }
  };

  const resolvedWarehouseName = settings.warehouseName.trim() || DEFAULT_SETTINGS.warehouseName;
  const resolvedWarehouseAddress =
    settings.warehouseAddress.trim() || DEFAULT_SETTINGS.warehouseAddress;

  return (
    <SlideOver
      open={open}
      onClose={onClose}
      size="lg"
      allowFullscreen
      title={
        lang === 'zh'
          ? 'PixiaTech 设置'
          : lang === 'en'
            ? 'PixiaTech Settings'
            : 'Paramètres PixiaTech'
      }
      subtitle={
        lang === 'zh'
          ? '仓库地址、交期、权限、自动化与提醒'
          : lang === 'en'
            ? 'Warehouse address, lead times, access, automation, and alerts'
            : 'Adresse d’entrepôt, délais, accès, automatisations et alertes'
      }
      headerBackdrop={<span className="chat-header-halo block h-full w-full opacity-85" />}
      headerBottom={
        <div
          role="tablist"
          aria-label={
            lang === 'zh'
              ? '设置分类'
              : lang === 'en'
                ? 'Settings sections'
                : 'Sections des paramètres'
          }
          className="relative grid grid-cols-5 gap-1 rounded-xl border border-[var(--line)] bg-slate-900/[0.05] p-1 dark:bg-white/[0.05]"
        >
          <span
            aria-hidden="true"
            style={{
              width: 'calc((100% - 24px) / 5)',
              transform: `translateX(calc(${activeTabIndex * 100}% + ${activeTabIndex * 4}px))`,
            }}
            className="pointer-events-none absolute top-1 bottom-1 left-1 rounded-[9px] border border-black/[0.07] bg-white shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] dark:border-white/[0.14] dark:bg-[#2a2c39] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_4px_12px_-4px_rgba(0,0,0,0.65)]"
          />
          {SETTINGS_TABS.map((tab, idx) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            const showCount = tab.id === 'actions' && pendingActionsCount > 0;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`settings-tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`settings-panel-${tab.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                    e.preventDefault();
                    const nextIdx =
                      (idx + (e.key === 'ArrowRight' ? 1 : SETTINGS_TABS.length - 1)) %
                      SETTINGS_TABS.length;
                    const nextTab = SETTINGS_TABS[nextIdx];
                    setActiveTab(nextTab.id);
                    document.getElementById(`settings-tab-${nextTab.id}`)?.focus();
                  }
                }}
                className={`relative z-10 inline-flex h-8 min-w-0 items-center justify-center gap-1.5 rounded-[9px] px-2 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                  selected
                    ? 'font-semibold text-[#111218] dark:text-[#f5f6fb]'
                    : 'text-[var(--muted)] hover:text-[var(--ink-soft)]'
                }`}
              >
                <Icon
                  className={`hidden h-3.5 w-3.5 shrink-0 sm:block ${
                    selected ? 'text-[var(--accent)]' : 'text-[var(--faint)]'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">
                  {lang === 'zh'
                    ? ({
                        general: '常规',
                        permissions: '权限',
                        access: '访问',
                        actions: '操作',
                        notifications: '提醒',
                      }[tab.id] ?? tab.label)
                    : lang === 'en'
                      ? ({
                          general: 'General',
                          permissions: 'Permissions',
                          access: 'Access',
                          actions: 'Actions',
                          notifications: 'Alerts',
                        }[tab.id] ?? tab.label)
                      : tab.label}
                </span>
                {showCount && (
                  <span className="font-mono text-[10.5px] font-semibold text-amber-700 tabular-nums dark:text-[#f3ad66]">
                    {pendingActionsCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      }
      footer={
        <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between gap-3 text-xs text-[var(--muted)]">
          <span className="truncate">
            {lang === 'zh'
              ? '自动保存 · 本地与服务器'
              : lang === 'en'
                ? 'Auto-saved · local and server'
                : 'Enregistrement automatique · local et serveur'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="obs-btn shrink-0 rounded-full px-4 py-2 text-xs font-medium"
          >
            {tl('Fermer')}
          </button>
        </div>
      }
    >
      <div className="mx-auto w-full max-w-[1440px] text-xs">
        {/* TAB 1: GÉNÉRAL (Entrepôt, Délais, E-mails…) */}
        {activeTab === 'general' && (
          <div
            role="tabpanel"
            id="settings-panel-general"
            aria-labelledby="settings-tab-general"
            className="space-y-3"
          >
            {/* Entreprise & entrepôt */}
            <GeneralAccordionSection
              id="warehouse"
              icon={Building2}
              title="Entreprise & entrepôt PixiaTech"
              description="Utilisée lors de la transmission des commandes, dans le suivi entrepôt et sur les fiches imprimées."
              trailing={<SectionHelpButton helpKey="settings.warehouse" />}
              open={openGeneralSections.has('warehouse')}
              onToggle={() => toggleGeneralSection('warehouse')}
            >
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                <div>
                  <div className="mb-1.5 flex items-center gap-1.5">
                    <label
                      htmlFor="settings-warehouse-name"
                      className="text-[11.5px] font-medium text-[var(--ink-soft)]"
                    >
                      Nom de l’entrepôt
                    </label>
                    <OptionHelpTip helpKey="settings.warehouse_name" />
                  </div>
                  <input
                    id="settings-warehouse-name"
                    type="text"
                    maxLength={120}
                    value={settings.warehouseName}
                    onChange={(e) => patch({warehouseName: e.target.value})}
                    onBlur={(e) =>
                      patch({
                        warehouseName: e.target.value.trim() || DEFAULT_SETTINGS.warehouseName,
                      })
                    }
                    placeholder={DEFAULT_SETTINGS.warehouseName}
                    className="obs-input w-full rounded-xl px-3.5 py-2.5 text-xs"
                  />
                </div>
                <div>
                  <div className="mb-1.5 flex items-center gap-1.5">
                    <label
                      htmlFor="settings-warehouse-address"
                      className="text-[11.5px] font-medium text-[var(--ink-soft)]"
                    >
                      Adresse complète
                    </label>
                    <OptionHelpTip helpKey="settings.warehouse_address" />
                  </div>
                  <input
                    id="settings-warehouse-address"
                    type="text"
                    maxLength={300}
                    value={settings.warehouseAddress}
                    onChange={(e) => patch({warehouseAddress: e.target.value})}
                    onBlur={(e) =>
                      patch({
                        warehouseAddress:
                          e.target.value.trim() || DEFAULT_SETTINGS.warehouseAddress,
                      })
                    }
                    placeholder={DEFAULT_SETTINGS.warehouseAddress}
                    className="obs-input w-full rounded-xl px-3.5 py-2.5 text-xs"
                  />
                </div>
              </div>

              <div className="flex items-start gap-2.5 border-t border-[var(--line)] pt-3 text-[11.5px] text-[var(--muted)]">
                <MapPin
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                  aria-hidden="true"
                />
                <p className="min-w-0 leading-relaxed">
                  Aperçu sur les documents :{' '}
                  <span className="font-medium text-[var(--ink-soft)]">
                    {resolvedWarehouseName}
                  </span>
                  <span className="mx-1.5 text-[var(--faint)]" aria-hidden="true">
                    ·
                  </span>
                  <span>{resolvedWarehouseAddress}</span>
                </p>
              </div>
            </GeneralAccordionSection>

            {/* Modèles d'e-mails clients */}
            <GeneralAccordionSection
              id="email_templates"
              icon={Mail}
              title="Modèles d’e-mails clients"
              description="Consultez, personnalisez et prévisualisez les e-mails envoyés aux clients (vérification, connexion, paiement, solde, compte activé)."
              open={openGeneralSections.has('email_templates')}
              onToggle={() => toggleGeneralSection('email_templates')}
            >
              <EmailTemplatesPanel open={open && openGeneralSections.has('email_templates')} />
            </GeneralAccordionSection>

            {/* Calcul des délais */}
            <GeneralAccordionSection
              id="lead_times"
              icon={Clock}
              title="Calcul des délais"
              description="Détermine la base de calcul automatique des échéances et des dates de livraison annoncées."
              trailing={<SectionHelpButton helpKey="settings.lead_times" />}
              open={openGeneralSections.has('lead_times')}
              onToggle={() => toggleGeneralSection('lead_times')}
            >
              <div>
                <div className="mb-2 flex items-center gap-1.5">
                  <p className="text-[11.5px] font-medium text-[var(--ink-soft)]">
                    Mode de calendrier
                  </p>
                  <OptionHelpTip helpKey="settings.calendar_mode" />
                </div>
                <div
                  role="radiogroup"
                  aria-label="Mode de calendrier"
                  className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
                >
                  {(
                    [
                      {
                        value: 'calendaires',
                        title: 'Jours calendaires',
                        desc: 'Inclut tous les jours de la semaine',
                      },
                      {
                        value: 'ouvrables',
                        title: 'Jours ouvrés',
                        desc: 'Hors week-ends et jours fériés FR',
                      },
                    ] as const
                  ).map((option) => {
                    const selected = settings.calendarMode === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => patch({calendarMode: option.value as CalendarMode})}
                        className={`flex items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-all ${
                          selected
                            ? 'border-[var(--accent)]/60 bg-[var(--accent)]/[0.08] ring-1 ring-[var(--accent)]/25'
                            : 'border-[var(--line)] bg-slate-900/[0.02] hover:border-[var(--line-strong)] dark:bg-white/[0.02]'
                        }`}
                      >
                        <Calendar
                          className={`mt-0.5 h-4 w-4 shrink-0 ${
                            selected ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                          }`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-[12.5px] font-semibold text-[var(--ink)]">
                            {option.title}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[var(--muted)]">{option.desc}</p>
                        </div>
                        {selected && (
                          <Check
                            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-4">
                {/* Bloc séparé : Validité des estimations */}
                <div className="rounded-xl border border-[var(--line)] bg-slate-900/[0.015] px-4 py-1 dark:bg-white/[0.02]">
                  <DaysInput
                    id="settings-validity-days"
                    label="Validité par estimation"
                    hint="Nombre de jours avant expiration automatique d’un devis non réglé"
                    min={7}
                    max={180}
                    value={settings.defaultValidityDays}
                    fallback={DEFAULT_SETTINGS.defaultValidityDays}
                    helpKey="settings.validity_days"
                    onChange={(next) => patch({defaultValidityDays: next})}
                  />
                </div>

                {/* Bloc groupé : Les 3 délais de référence (seuils d’alerte) */}
                <div className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-slate-900/[0.015] px-4 py-1 dark:bg-white/[0.02]">
                  <DaysInput
                    id="settings-supplier-lead"
                    label="Délai fournisseur"
                    hint="Durée prévue de préparation : une alerte s’affiche si le fournisseur dépasse ce délai"
                    min={0}
                    max={90}
                    value={settings.defaultSupplierLeadDays}
                    fallback={DEFAULT_SETTINGS.defaultSupplierLeadDays}
                    helpKey="settings.lead_supplier"
                    onChange={(next) => patch({defaultSupplierLeadDays: next})}
                  />
                  <DaysInput
                    id="settings-forwarder-lead"
                    label="Délai transitaire"
                    hint="Durée prévue de transport : une alerte s’affiche si le transitaire dépasse ce délai"
                    min={0}
                    max={60}
                    value={settings.defaultForwarderLeadDays ?? 6}
                    fallback={DEFAULT_SETTINGS.defaultForwarderLeadDays ?? 6}
                    helpKey="settings.lead_forwarder"
                    onChange={(next) => patch({defaultForwarderLeadDays: next})}
                  />
                  <DaysInput
                    id="settings-internal-lead"
                    label="Délai PixiaTech"
                    hint="Durée prévue de contrôle et livraison finale : une alerte s’affiche en cas de dépassement"
                    min={0}
                    max={60}
                    value={settings.defaultInternalLeadDays}
                    fallback={DEFAULT_SETTINGS.defaultInternalLeadDays}
                    helpKey="settings.lead_internal"
                    onChange={(next) => patch({defaultInternalLeadDays: next})}
                  />
                </div>

                {/* Bloc séparé : Marge de sécurité */}
                <div className="mt-5 rounded-xl border border-[var(--line)] bg-slate-900/[0.015] px-4 py-1 dark:bg-white/[0.02]">
                  <DaysInput
                    id="settings-client-margin"
                    label="Marge de sécurité client (optionnelle)"
                    hint="Jours ajoutés à la date annoncée pour absorber les imprévus"
                    min={0}
                    max={30}
                    value={settings.clientMarginDays ?? 0}
                    fallback={DEFAULT_SETTINGS.clientMarginDays ?? 0}
                    helpKey="settings.client_margin"
                    onChange={(next) => patch({clientMarginDays: next})}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-slate-900/[0.025] px-3.5 py-2.5 text-[11.5px] dark:bg-white/[0.03]">
                <span className="inline-flex items-center gap-1.5 text-[var(--muted)]">
                  <span>Délai total annoncé au client (calcul automatique)</span>
                  <OptionHelpTip helpKey="settings.lead_total" />
                </span>
                <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                  {settings.defaultSupplierLeadDays} + {settings.defaultForwarderLeadDays ?? 6} +{' '}
                  {settings.defaultInternalLeadDays}
                  {(settings.clientMarginDays ?? 0) > 0
                    ? ` + ${settings.clientMarginDays} marge`
                    : ''}{' '}
                  ={' '}
                  <span className="text-[var(--accent)]">
                    {settings.defaultSupplierLeadDays +
                      (settings.defaultForwarderLeadDays ?? 6) +
                      settings.defaultInternalLeadDays +
                      (settings.clientMarginDays ?? 0)}{' '}
                    j
                  </span>
                </span>
              </div>
            </GeneralAccordionSection>

            {/* Calcul des marges (paliers de risque arrondis par pas de 5 %) */}
            <GeneralAccordionSection
              id="margins"
              icon={TrendingUp}
              title="Calcul des marges"
              description="Réglez les paliers de couverture du coût d’achat (acompte ou remise ÷ prix d’achat, arrondi par pas de 5 %). Le vert reste réservé aux dossiers attribués « Moi »."
              trailing={<SectionHelpButton helpKey="settings.margins" />}
              open={openGeneralSections.has('margins')}
              onToggle={() => toggleGeneralSection('margins')}
            >
              {(() => {
                const marginCfg: MarginRiskSettings = normalizeMarginRiskSettings(
                  settings.marginRisk ?? DEFAULT_MARGIN_RISK_SETTINGS,
                );
                const updateMargin = (partial: Partial<MarginRiskSettings>) => {
                  const next = normalizeMarginRiskSettings({...marginCfg, ...partial});
                  patch({marginRisk: next});
                };

                return (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-slate-900/[0.02] px-4 py-3 dark:bg-white/[0.02]">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <p className="text-[12.5px] font-semibold text-[var(--ink)]">
                            Base de comparaison
                          </p>
                          <OptionHelpTip helpKey="settings.margin_base" />
                        </div>
                        <p className="text-[11px] text-[var(--muted)]">
                          Comparer l’acompte et la remise au prix d’achat en hors taxe (défaut) ou en TTC.
                        </p>
                      </div>
                      <div
                        role="group"
                        aria-label="Base de comparaison HT ou TTC"
                        className="obs-well inline-flex rounded-full p-0.5"
                      >
                        {(['HT', 'TTC'] as const).map((base) => {
                          const active = marginCfg.taxBase === base;
                          return (
                            <button
                              key={base}
                              type="button"
                              aria-pressed={active}
                              onClick={() => updateMargin({taxBase: base})}
                              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                                active
                                  ? 'obs-thumb text-[var(--ink)]'
                                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
                              }`}
                            >
                              {base}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Visual bar preview of the 3 zones */}
                    <div className="space-y-2">
                      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-900/[0.08] dark:bg-white/[0.08]">
                        <div
                          className="h-full bg-rose-500/80 transition-all dark:bg-[#ff7a8a]"
                          style={{
                            width: `${Math.min(100, (marginCfg.redMaxPercent / 150) * 100)}%`,
                          }}
                          title={`Rouge : 0 % à ${marginCfg.redMaxPercent} %`}
                        />
                        <div
                          className="h-full bg-amber-500/85 transition-all dark:bg-[#f3ad66]"
                          style={{
                            width: `${Math.min(
                              100,
                              ((marginCfg.orangeMaxPercent - marginCfg.redMaxPercent) / 150) * 100,
                            )}%`,
                          }}
                          title={`Orange : ${marginCfg.redMaxPercent} % à ${marginCfg.orangeMaxPercent} %`}
                        />
                        <div className="h-full flex-1 bg-slate-400/35 dark:bg-white/15" />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium">
                        <span className="inline-flex items-center gap-1.5 text-rose-700 dark:text-[#ff7a8a]">
                          <span className="h-2 w-2 rounded-full bg-rose-500 dark:bg-[#ff7a8a]" />
                          Rouge (validation admin) : 0 – {marginCfg.redMaxPercent} %
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-[#f3ad66]">
                          <span className="h-2 w-2 rounded-full bg-amber-500 dark:bg-[#f3ad66]" />
                          Orange (confirmation) : {marginCfg.redMaxPercent} – {marginCfg.orangeMaxPercent} %
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-[var(--muted)]">
                          <span className="h-2 w-2 rounded-full bg-slate-400/60 dark:bg-white/30" />
                          Sans alerte : {marginCfg.orangeMaxPercent} % et +
                        </span>
                      </div>
                    </div>

                    <div className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
                      <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-[12.5px] font-semibold text-rose-700 dark:text-[#ff7a8a]">
                              Seuil max badge rouge (risque élevé)
                            </p>
                            <OptionHelpTip helpKey="settings.margin_red" />
                          </div>
                          <p className="text-[11px] text-[var(--muted)]">
                            En dessous de ce pourcentage de couverture du coût d’achat, validation admin obligatoire.
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                          <input
                            type="range"
                            min={5}
                            max={150}
                            step={5}
                            value={marginCfg.redMaxPercent}
                            onChange={(e) =>
                              updateMargin({redMaxPercent: Number(e.target.value)})
                            }
                            aria-label="Seuil maximal rouge en pourcentage"
                            className="w-28 accent-rose-500"
                          />
                          <span className="obs-input inline-flex h-8 w-16 items-center justify-center rounded-lg font-mono text-xs font-semibold tabular-nums text-[var(--ink)]">
                            {marginCfg.redMaxPercent} %
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-[12.5px] font-semibold text-amber-700 dark:text-[#f3ad66]">
                              Seuil max badge orange (zone limite)
                            </p>
                            <OptionHelpTip helpKey="settings.margin_orange" />
                          </div>
                          <p className="text-[11px] text-[var(--muted)]">
                            Entre le seuil rouge et ce seuil, le commercial confirme avant de poursuivre. Au-delà, aucun badge n’est affiché.
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                          <input
                            type="range"
                            min={marginCfg.redMaxPercent + 5}
                            max={200}
                            step={5}
                            value={marginCfg.orangeMaxPercent}
                            onChange={(e) =>
                              updateMargin({orangeMaxPercent: Number(e.target.value)})
                            }
                            aria-label="Seuil maximal orange en pourcentage"
                            className="w-28 accent-amber-500"
                          />
                          <span className="obs-input inline-flex h-8 w-16 items-center justify-center rounded-lg font-mono text-xs font-semibold tabular-nums text-[var(--ink)]">
                            {marginCfg.orangeMaxPercent} %
                          </span>
                        </div>
                      </div>
                    </div>

                    <p className="text-[11px] leading-relaxed text-[var(--muted)]">
                      Les calculs sont effectués côté serveur avec arrondi par pas de 5 % : les commerciaux ne voient jamais ni prix d’achat, ni marge, ni seuil exact.
                    </p>
                  </div>
                );
              })()}
            </GeneralAccordionSection>

            {/* Aide contextuelle globale */}
            <GeneralAccordionSection
              id="show_help"
              icon={HelpCircle}
              title="Aide contextuelle"
              description="Explique chaque option pour les nouveaux utilisateurs via les boutons « i » et le guide complet. Désactivable à tout moment."
              trailing={<SectionHelpButton helpKey="settings.show_help" visibleOverride />}
              open={openGeneralSections.has('show_help')}
              onToggle={() => toggleGeneralSection('show_help')}
            >
              <div className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
                <div className="flex items-start justify-between gap-4 py-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-[13px] font-medium text-[var(--ink)]">Afficher l’aide</p>
                      <OptionHelpTip helpKey="settings.show_help" visibleOverride />
                    </div>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-[var(--muted)]">
                      Désactivez cette option si vous connaissez déjà tous les écrans de PixiaTech. Vous pourrez la réactiver ici ou depuis le guide.
                    </p>
                  </div>
                  <div className="mt-1 shrink-0">
                    <ToggleSwitch
                      checked={settings.showContextualHelp ?? true}
                      label="Afficher l’aide"
                      onChange={(next) => patch({showContextualHelp: next})}
                    />
                  </div>
                </div>
                {onOpenHelpGuide && (
                  <div className="flex flex-wrap items-center justify-between gap-3 py-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-[13px] font-medium text-[var(--ink)]">
                          Guide complet PixiaTech
                        </p>
                        <OptionHelpTip helpKey="settings.guide_open" visibleOverride />
                      </div>
                      <p className="mt-0.5 text-[11.5px] leading-relaxed text-[var(--muted)]">
                        Retrouvez toutes les nouvelles options (marge rouge, relouer, badges verts, langues partenaires…) filtrées par rôle.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenHelpGuide}
                      className="obs-btn h-8 shrink-0 rounded-full px-3.5 text-xs font-medium whitespace-nowrap"
                    >
                      <BookOpen className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                      <span>Ouvrir le guide complet</span>
                    </button>
                  </div>
                )}
              </div>
            </GeneralAccordionSection>

            {/* Problème à l'arrivée — Solutions proposées au client (admin uniquement) */}
            <GeneralAccordionSection
              id="arrival_issue"
              icon={AlertTriangle}
              title="Problème à l’arrivée"
              description="Choisissez les solutions affichées au client lorsqu’un problème est signalé à la réception entrepôt. Si les deux sont désactivées, seul le message explicatif est envoyé."
              trailing={<SectionHelpButton helpKey="settings.arrival_issue" />}
              open={openGeneralSections.has('arrival_issue')}
              onToggle={() => toggleGeneralSection('arrival_issue')}
            >
              <div className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
                <div className="flex items-start justify-between gap-4 py-3.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-[13px] font-medium text-[var(--ink)]">
                        Refaire une commande
                      </p>
                      <OptionHelpTip helpKey="settings.arrival_reorder" />
                    </div>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-[var(--muted)]">
                      Propose au client de relancer la fabrication d’un nouveau lot.
                    </p>
                  </div>
                  <div className="mt-0.5 shrink-0">
                    <ToggleSwitch
                      checked={arrivalIssueCfg.reorderEnabled}
                      label="Proposer de refaire une commande"
                      onChange={(next) => {
                        if (!arrivalIssueSaving) void handleToggleArrivalIssueOption('reorderEnabled', next);
                      }}
                    />
                  </div>
                </div>
                <div className="flex items-start justify-between gap-4 py-3.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-[13px] font-medium text-[var(--ink)]">Remboursement</p>
                      <OptionHelpTip helpKey="settings.arrival_refund" />
                    </div>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-[var(--muted)]">
                      Propose au client de demander un remboursement de l’acompte encaissé.
                    </p>
                  </div>
                  <div className="mt-0.5 shrink-0">
                    <ToggleSwitch
                      checked={arrivalIssueCfg.refundEnabled}
                      label="Proposer un remboursement"
                      onChange={(next) => {
                        if (!arrivalIssueSaving) void handleToggleArrivalIssueOption('refundEnabled', next);
                      }}
                    />
                  </div>
                </div>
              </div>
              {arrivalIssueMsg && (
                <p className="text-[11.5px] text-[var(--ink-soft)]">{arrivalIssueMsg}</p>
              )}
            </GeneralAccordionSection>

            {/* Langues des comptes partenaires (FR / EN / ZH simplifié) */}
            <GeneralAccordionSection
              id="partner_languages"
              icon={Globe}
              title={
                lang === 'zh'
                  ? '合作方账户语言'
                  : lang === 'en'
                    ? 'Partner account languages'
                    : 'Langues des comptes partenaires'
              }
              description={
                lang === 'zh'
                  ? '供应商和货代界面的默认语言（FR / EN / 中文）。产品/订单编号及管理员历史记录保持法语。'
                  : lang === 'en'
                    ? 'Default interface language for supplier and forwarder portals (FR / EN / 中文). Product/order references and admin history stay in French.'
                    : 'Langue par défaut de l’interface fournisseur et transitaire (FR / EN / 中文). Les références produits/commandes et l’historique admin restent en français.'
              }
              trailing={<SectionHelpButton helpKey="settings.partner_languages" />}
              open={openGeneralSections.has('partner_languages')}
              onToggle={() => toggleGeneralSection('partner_languages')}
            >
              <div className="space-y-3 rounded-2xl border border-[var(--line)] bg-slate-900/[0.02] p-4 dark:bg-white/[0.025]">
                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                    {lang === 'zh' ? '供应商' : lang === 'en' ? 'Suppliers' : 'Fournisseurs'}
                  </p>
                  <div className="divide-y divide-[var(--line)]">
                    {SUPPLIERS.map((s) => {
                      const val = normalizePartnerLanguage(resolvedPartnerLangs[s.id]);
                      return (
                        <div key={s.id} className="flex items-center justify-between gap-3 py-2">
                          <div className="min-w-0">
                            <p className="truncate text-[12.5px] font-medium text-[var(--ink)]">
                              {s.name}
                            </p>
                            <p className="truncate text-[11px] text-[var(--muted)]">
                              {s.city} · {s.contactName}
                            </p>
                          </div>
                          <select
                            aria-label={`Langue pour ${s.name}`}
                            value={val}
                            disabled={partnerLangSavingId === s.id}
                            onChange={(e) =>
                              void handleSavePartnerLang(
                                s.id,
                                normalizePartnerLanguage(e.target.value),
                              )
                            }
                            className="obs-input h-8 shrink-0 rounded-lg px-2.5 text-xs font-medium text-[var(--ink)] focus:outline-none disabled:opacity-60"
                          >
                            {PARTNER_LANGUAGES.map((opt) => (
                              <option key={opt.code} value={opt.code}>
                                {opt.flag} · {opt.nativeLabel}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="border-t border-[var(--line)] pt-3">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                    {lang === 'zh' ? '货代' : lang === 'en' ? 'Forwarders' : 'Transitaires'}
                  </p>
                  <div className="divide-y divide-[var(--line)]">
                    {FORWARDERS.map((f) => {
                      const val = normalizePartnerLanguage(resolvedPartnerLangs[f.id]);
                      return (
                        <div key={f.id} className="flex items-center justify-between gap-3 py-2">
                          <div className="min-w-0">
                            <p className="truncate text-[12.5px] font-medium text-[var(--ink)]">
                              {f.name}
                            </p>
                            <p className="truncate text-[11px] text-[var(--muted)]">
                              {f.city} · {f.contactName}
                            </p>
                          </div>
                          <select
                            aria-label={`Langue pour ${f.name}`}
                            value={val}
                            disabled={partnerLangSavingId === f.id}
                            onChange={(e) =>
                              void handleSavePartnerLang(
                                f.id,
                                normalizePartnerLanguage(e.target.value),
                              )
                            }
                            className="obs-input h-8 shrink-0 rounded-lg px-2.5 text-xs font-medium text-[var(--ink)] focus:outline-none disabled:opacity-60"
                          >
                            {PARTNER_LANGUAGES.map((opt) => (
                              <option key={opt.code} value={opt.code}>
                                {opt.flag} · {opt.nativeLabel}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>
                {partnerLangMsg && (
                  <p className="text-[11.5px] text-[var(--ink-soft)]">{partnerLangMsg}</p>
                )}
              </div>
            </GeneralAccordionSection>

            {/* Préparation PWA et notifications push */}
            <GeneralAccordionSection
              id="pwa"
              icon={Smartphone}
              title="Application installable & notifications"
              description="Prépare l’installation sur mobile (PWA) et l’activation volontaire des notifications push sur cet appareil (aucune demande automatique au chargement)."
              trailing={<SectionHelpButton helpKey="settings.pwa" />}
              open={openGeneralSections.has('pwa')}
              onToggle={() => toggleGeneralSection('pwa')}
            >
              <div className="space-y-3 rounded-2xl border border-[var(--line)] bg-slate-900/[0.02] p-4 dark:bg-white/[0.025]">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <p className="text-[12.5px] font-semibold text-[var(--ink)]">
                        Installer l’application
                      </p>
                      <OptionHelpTip helpKey="alertes.pwa_install" />
                    </div>
                    <p className="text-[11px] text-[var(--muted)]">
                      Android / Chrome : installation en un clic · iPhone : via Partager → Sur l’écran d’accueil.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleInstallAppClick()}
                    className="obs-btn h-8 rounded-full px-3.5 text-xs font-medium"
                  >
                    <Download className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                    <span>Installer l’application</span>
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-[var(--line)] pt-3">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <p className="text-[12.5px] font-semibold text-[var(--ink)]">
                        Activer les notifications
                      </p>
                      <OptionHelpTip helpKey="alertes.pwa_notifications" />
                    </div>
                    <p className="text-[11px] text-[var(--muted)]">
                      Enregistre cet appareil ({detectBrowserLabel()}) pour les futures notifications push (HTTPS requis).
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={Boolean(settings.pushNotificationsEnabled)}
                    label="Activer les notifications"
                    onChange={(next) => void handleTogglePushPref(next)}
                  />
                </div>

                {pwaFeedback && (
                  <p className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent)]/[0.08] px-3 py-2 text-[11.5px] text-[var(--ink-soft)]">
                    {pwaFeedback}
                  </p>
                )}

                {showIosInstallGuide && (
                  <div className="rounded-xl border border-sky-500/35 bg-sky-500/[0.08] px-3.5 py-2.5 text-[11.5px] leading-relaxed text-[var(--ink-soft)]">
                    <p className="font-semibold text-[var(--ink)]">Installation sur iPhone / iPad</p>
                    <p className="mt-1">
                      1. Appuyez sur le bouton <strong>Partager</strong> dans Safari.
                      <br />
                      2. Choisissez <strong>Sur l’écran d’accueil</strong>.
                      <br />
                      3. Ouvrez l’application depuis l’icône ajoutée pour pouvoir activer les notifications.
                    </p>
                  </div>
                )}
              </div>
            </GeneralAccordionSection>
          </div>
        )}

        {/* TAB 2: ACCÈS & RÈGLES */}
        {activeTab === 'access' && (
          <div
            role="tabpanel"
            id="settings-panel-access"
            aria-labelledby="settings-tab-access"
            className="space-y-6"
          >
            <SectionHeading
              icon={Shield}
              title="Paiements, comptes & visibilité"
              description="Contrôles globaux appliqués aux commandes, aux comptes clients et à l’équipe commerciale."
              trailing={<SectionHelpButton helpKey="settings.access_rules" />}
            />

            <div className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
              <RuleSwitchRow
                icon={Lock}
                title="Bloquer l’expédition client si le solde est impayé"
                description="Sauf si l’échéance du solde est définie « à la livraison ». L’administrateur peut forcer l’expédition au cas par cas."
                checked={settings.requireFullPaymentBeforeShipment}
                helpKey="settings.require_full_payment"
                onChange={(next) => patch({requireFullPaymentBeforeShipment: next})}
              />
              <RuleSwitchRow
                icon={UserCheck}
                title="Activer le compte client dès le paiement de l’acompte"
                description="Si désactivé, le compte client reste provisoire jusqu’au règlement intégral de la commande."
                checked={settings.activateAccountOnDeposit}
                helpKey="settings.activate_on_deposit"
                onChange={(next) => patch({activateAccountOnDeposit: next})}
              />
              <div className="py-3">
                <div className="rounded-xl border border-amber-500/50 bg-amber-500/[0.08] px-3.5 py-2 dark:border-[#f3ad66]/45 dark:bg-[#f3ad66]/[0.08]">
                  <div className="mb-1 flex items-center gap-1.5">
                    <AlertTriangle
                      className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-[#f3ad66]"
                      aria-hidden="true"
                    />
                    <span className="rounded-full border border-amber-600/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-900 dark:border-[#f3ad66]/40 dark:bg-[#f3ad66]/15 dark:text-[#f7c894]">
                      À confirmer
                    </span>
                    <span className="text-[11px] text-amber-800/90 dark:text-[#f3ad66]/90">
                      Point en attente de validation client
                    </span>
                  </div>
                  <RuleSwitchRow
                    icon={Eye}
                    title="Autoriser les commerciaux à voir les prix d’achat et marges"
                    description="Masqué par défaut afin de cloisonner la tarification fournisseur."
                    checked={settings.commercialCanSeePurchasePrices}
                    helpKey="settings.commercial_purchase_prices"
                    onChange={(next) => patch({commercialCanSeePurchasePrices: next})}
                  />
                </div>
              </div>
            </div>

            <p className="text-[11.5px] leading-relaxed text-[var(--muted)]">
              Les permissions de partage vers le fournisseur et le transitaire se règlent dossier
              par dossier lors de la transmission.
            </p>
          </div>
        )}

        {/* TAB 3: ACTIONS & AUTOMATISATIONS */}
        {activeTab === 'actions' && (
          <div
            role="tabpanel"
            id="settings-panel-actions"
            aria-labelledby="settings-tab-actions"
            className="space-y-6"
          >
            <SectionHeading
              icon={Zap}
              title="Automatisations planifiées"
              description="Exécutez manuellement les traitements de maintenance. Chaque action est idempotente."
              trailing={
                <div className="flex items-center gap-2">
                  <SectionHelpButton helpKey="settings.automations" />
                  <span
                    className={`font-mono text-[11px] font-medium tabular-nums ${
                      pendingActionsCount > 0
                        ? 'text-amber-700 dark:text-[#f3ad66]'
                        : 'text-[var(--muted)]'
                    }`}
                  >
                    {pendingActionsCount > 0
                      ? `${pendingActionsCount} en attente`
                      : 'Tout est à jour'}
                  </span>
                </div>
              }
            />

            <div className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
              <div className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span
                    className={`mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                      eligibleExpiredCount > 0
                        ? 'border-amber-300/70 bg-amber-50 text-amber-700 dark:border-[#f3ad66]/35 dark:bg-[#f3ad66]/10 dark:text-[#f3ad66]'
                        : 'border-[var(--line)] bg-slate-900/[0.025] text-[var(--muted)] dark:bg-white/[0.03]'
                    }`}
                  >
                    <Clock className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-[13px] font-semibold text-[var(--ink)]">
                        Expiration automatique des estimations ({settings.defaultValidityDays} j)
                      </p>
                      <OptionHelpTip helpKey="settings.auto_expire" />
                    </div>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--muted)]">
                      {eligibleExpiredCount > 0
                        ? `${eligibleExpiredCount} estimation${eligibleExpiredCount > 1 ? 's' : ''} non payée${eligibleExpiredCount > 1 ? 's' : ''} échue${eligibleExpiredCount > 1 ? 's' : ''}. Déplace en corbeille et désactive le compte provisoire uniquement s’il n’a aucun autre dossier actif ou payé.`
                        : 'Aucune estimation échue à traiter pour le moment.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onRunExpirationJob}
                  className="obs-btn-primary h-9 shrink-0 rounded-full px-4 text-xs font-semibold whitespace-nowrap"
                >
                  <Play className="h-3 w-3" aria-hidden="true" />
                  Exécuter ({eligibleExpiredCount})
                </button>
              </div>

              <div className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span
                    className={`mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                      eligibleBalanceReminderCount > 0
                        ? 'border-amber-300/70 bg-amber-50 text-amber-700 dark:border-[#f3ad66]/35 dark:bg-[#f3ad66]/10 dark:text-[#f3ad66]'
                        : 'border-[var(--line)] bg-slate-900/[0.025] text-[var(--muted)] dark:bg-white/[0.03]'
                    }`}
                  >
                    <MailWarning className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-[13px] font-semibold text-[var(--ink)]">
                        Envoyer les rappels de solde
                      </p>
                      <OptionHelpTip helpKey="settings.auto_balance_reminder" />
                    </div>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--muted)]">
                      {eligibleBalanceReminderCount > 0
                        ? `${eligibleBalanceReminderCount} commande${eligibleBalanceReminderCount > 1 ? 's' : ''} avec solde en attente avant expédition.`
                        : 'Aucun rappel de solde à envoyer pour le moment.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onSendBalanceReminders}
                  className="obs-btn h-9 shrink-0 rounded-full px-4 text-xs font-medium whitespace-nowrap"
                >
                  <MailWarning className="h-3.5 w-3.5" aria-hidden="true" />
                  Relancer ({eligibleBalanceReminderCount})
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: NOTIFICATIONS */}
        {activeTab === 'notifications' && (
          <div
            role="tabpanel"
            id="settings-panel-notifications"
            aria-labelledby="settings-tab-notifications"
            className="space-y-5"
          >
            <SectionHeading
              icon={BellRing}
              title={editingEvent ? editingEvent.label : 'Centre de notifications par thèmes'}
              description={
                editingEvent
                  ? 'Personnalisez le message par canal. Enregistrement automatique.'
                  : '12 groupes repliables · Tout est désactivé par défaut · Chaque événement garde ses 3 canaux (e-mail, SMS, app).'
              }
              trailing={
                editingEvent ? (
                  <button
                    type="button"
                    onClick={() => setEditingEvent(null)}
                    className="obs-btn h-8 rounded-full px-3 text-xs font-medium whitespace-nowrap"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Retour</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <SectionHelpButton helpKey="alertes.main" />
                    <span className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
                      {enabledNotificationCells}/{totalNotificationCells} actives
                    </span>
                  </div>
                )
              }
            />

            {!editingEvent ? (
              <AlertesAccordionPanel
                settings={settings}
                onChange={onChange}
                onToggleChannel={toggleChannel}
                onEditTemplate={(ev) => {
                  setEditingEvent(ev);
                  setEditorChannel('email');
                }}
                onDeleteCustomEvent={handleDeleteCustomEvent}
                onCreateCustomEvent={handleCreateCustomEvent}
              />
            ) : (
              /* Inline message template editor replacing ONLY the table area */
              <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-white/60 dark:bg-white/[0.02]">
                {/* Header transforms into 3-tab channel bar matching top tabs */}
                <div className="border-b border-[var(--line)] bg-slate-900/[0.025] p-2 dark:bg-white/[0.025]">
                  <div
                    role="tablist"
                    aria-label="Canaux du message"
                    className="relative grid grid-cols-3 gap-1 rounded-xl border border-[var(--line)] bg-slate-900/[0.05] p-1 dark:bg-white/[0.05]"
                  >
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc((100%-16px)/3)] rounded-[9px] border border-black/[0.07] bg-white shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] dark:border-white/[0.14] dark:bg-[#2a2c39] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_4px_12px_-4px_rgba(0,0,0,0.65)] ${
                        editorChannelIndex === 0
                          ? 'translate-x-0'
                          : editorChannelIndex === 1
                            ? 'translate-x-[calc(100%+4px)]'
                            : 'translate-x-[calc(200%+8px)]'
                      }`}
                    />
                    {ALL_CHANNELS.map((ch) => {
                      const ChannelIcon = CHANNEL_ICONS[ch];
                      const selected = editorChannel === ch;
                      const isOverridden = Boolean(
                        settings.notificationTemplates?.[editingEvent.id]?.[ch],
                      );
                      return (
                        <button
                          key={ch}
                          type="button"
                          role="tab"
                          aria-selected={selected}
                          onClick={() => setEditorChannel(ch)}
                          className={`relative z-10 inline-flex h-8 items-center justify-center gap-1.5 rounded-[9px] px-2 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                            selected
                              ? 'font-semibold text-[#111218] dark:text-[#f5f6fb]'
                              : 'text-[var(--muted)] hover:text-[var(--ink-soft)]'
                          }`}
                        >
                          <ChannelIcon
                            className={`h-3.5 w-3.5 ${selected ? 'text-[var(--accent)]' : 'text-[var(--faint)]'}`}
                            aria-hidden="true"
                          />
                          <span>{NOTIFICATION_CHANNEL_LABELS[ch]}</span>
                          {isOverridden && (
                            <span
                              title="Modifié"
                              className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Sliding 3-pane content */}
                <div className="overflow-hidden">
                  <div
                    className="flex w-[300%] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
                    style={{
                      transform: `translateX(-${editorChannelIndex * (100 / 3)}%)`,
                    }}
                  >
                    {ALL_CHANNELS.map((ch) => {
                      const tpl = getResolvedTemplate(
                        settings,
                        editingEvent.id,
                        editingEvent.label,
                        ch,
                      );
                      const defaults = getDefaultTemplateForEvent(
                        editingEvent.id,
                        editingEvent.label,
                      );
                      const smsLen = tpl.body.length;
                      const smsSegments = Math.max(1, Math.ceil(smsLen / 160));
                      const isActivePane = editorChannel === ch;

                      return (
                        <div key={ch} className="w-1/3 space-y-4 p-4">
                          {ch === 'email' && (
                            <div>
                              <label
                                htmlFor={`tpl-subject-${editingEvent.id}`}
                                className="mb-1.5 block text-[11.5px] font-medium text-[var(--ink-soft)]"
                              >
                                Objet de l’e-mail
                              </label>
                              <input
                                id={`tpl-subject-${editingEvent.id}`}
                                type="text"
                                tabIndex={isActivePane ? 0 : -1}
                                value={tpl.subject ?? defaults.email.subject}
                                onChange={(e) =>
                                  updateTemplateField(
                                    editingEvent.id,
                                    editingEvent.label,
                                    ch,
                                    'subject',
                                    e.target.value,
                                  )
                                }
                                className="obs-input w-full rounded-xl px-3 py-2 text-xs"
                              />
                            </div>
                          )}

                          {ch === 'app' && (
                            <div>
                              <label
                                htmlFor={`tpl-title-${editingEvent.id}`}
                                className="mb-1.5 block text-[11.5px] font-medium text-[var(--ink-soft)]"
                              >
                                Titre de l’alerte
                              </label>
                              <input
                                id={`tpl-title-${editingEvent.id}`}
                                type="text"
                                tabIndex={isActivePane ? 0 : -1}
                                value={tpl.title ?? defaults.app.title}
                                onChange={(e) =>
                                  updateTemplateField(
                                    editingEvent.id,
                                    editingEvent.label,
                                    ch,
                                    'title',
                                    e.target.value,
                                  )
                                }
                                className="obs-input w-full rounded-xl px-3 py-2 text-xs"
                              />
                            </div>
                          )}

                          <div>
                            <div className="mb-1.5 flex items-center justify-between gap-2">
                              <label
                                htmlFor={`tpl-body-${editingEvent.id}-${ch}`}
                                className="text-[11.5px] font-medium text-[var(--ink-soft)]"
                              >
                                Message
                              </label>
                              {ch === 'sms' && (
                                <span
                                  className={`font-mono text-[11px] tabular-nums ${
                                    smsLen > 160
                                      ? 'font-semibold text-amber-700 dark:text-[#f3ad66]'
                                      : 'text-[var(--muted)]'
                                  }`}
                                >
                                  {smsLen} / 160 car.
                                  {smsSegments > 1 ? ` · ${smsSegments} SMS` : ''}
                                </span>
                              )}
                            </div>
                            <textarea
                              id={`tpl-body-${editingEvent.id}-${ch}`}
                              ref={isActivePane ? bodyTextareaRef : undefined}
                              rows={ch === 'sms' ? 3 : 4}
                              tabIndex={isActivePane ? 0 : -1}
                              value={tpl.body}
                              onChange={(e) =>
                                updateTemplateField(
                                  editingEvent.id,
                                  editingEvent.label,
                                  ch,
                                  'body',
                                  e.target.value,
                                )
                              }
                              className="obs-input w-full resize-none rounded-xl px-3 py-2 text-xs leading-relaxed"
                            />
                          </div>

                          {/* Clickable auto-insert variables */}
                          <div>
                            <p className="mb-1.5 text-[10.5px] font-medium text-[var(--muted)]">
                              Insérer un élément automatique :
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {NOTIFICATION_VARIABLES.map((variable) => (
                                <button
                                  key={variable.token}
                                  type="button"
                                  tabIndex={isActivePane ? 0 : -1}
                                  onClick={() => handleInsertVariable(variable.token)}
                                  className="rounded-full border border-[var(--line)] bg-slate-900/[0.03] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-soft)] transition-colors hover:border-[var(--accent)]/40 hover:bg-[var(--accent)]/[0.08] hover:text-[var(--ink)] dark:bg-white/[0.04]"
                                >
                                  + {variable.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Live preview with sample data */}
                          <div className="rounded-xl border border-[var(--line)] bg-slate-900/[0.025] p-3 dark:bg-white/[0.03]">
                            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                              Aperçu en direct (données d’exemple)
                            </p>
                            {ch === 'email' && (
                              <p className="mb-1 text-xs font-semibold text-[var(--ink)]">
                                {renderTemplateWithSample(tpl.subject ?? defaults.email.subject)}
                              </p>
                            )}
                            {ch === 'app' && (
                              <p className="mb-1 text-xs font-semibold text-[var(--ink)]">
                                {renderTemplateWithSample(tpl.title ?? defaults.app.title)}
                              </p>
                            )}
                            <p className="whitespace-pre-wrap text-xs leading-relaxed text-[var(--ink-soft)]">
                              {renderTemplateWithSample(tpl.body)}
                            </p>
                          </div>

                          {/* Editor footer actions */}
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3">
                            <button
                              type="button"
                              tabIndex={isActivePane ? 0 : -1}
                              onClick={() => setEditingEvent(null)}
                              className="obs-btn rounded-full px-3 py-1.5 text-xs font-medium"
                            >
                              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                              Retour au tableau
                            </button>
                            <button
                              type="button"
                              tabIndex={isActivePane ? 0 : -1}
                              disabled={!tpl.isCustom}
                              onClick={() => resetTemplateChannel(editingEvent.id, ch)}
                              className="obs-btn rounded-full px-3 py-1.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <RotateCcw className="h-3 w-3" aria-hidden="true" />
                              Rétablir le message par défaut
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
        {/* Global Permissions Tab */}
        {activeTab === 'permissions' && (
          <div
            role="tabpanel"
            id="settings-panel-permissions"
            aria-labelledby="settings-tab-permissions"
            className="space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-[var(--ink)]">
                    Permissions par défaut (toutes les commandes)
                  </h3>
                  <SectionHelpButton helpKey="settings.permissions" />
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                  Ces réglages s’appliquent par défaut au fournisseur et au transitaire, et sont
                  strictement filtrés côté serveur. Pour une commande précise, activez « Exception »
                  dans la fenêtre de transmission.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {permSavedFlash && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-[#4fdc9f]">
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Enregistré
                  </span>
                )}
                <button
                  type="button"
                  disabled={!onSaveDefaultPermissions || isSavingDefaults || (!permsDirty && defaultPermissions?.applyToAll === true)}
                  onClick={() => void handleSaveGlobalPerms()}
                  className="obs-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSavingDefaults ? tl('Enregistrement…') : tl('Enregistrer les permissions')}
                </button>
              </div>
            </div>

            {permSaveError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-800 dark:text-[#ffb3bc]">
                {permSaveError}
              </div>
            )}

            <div className="overflow-x-auto rounded-2xl border border-[var(--line)]">
              <table className="w-full min-w-[480px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--line)] bg-slate-900/[0.025] dark:bg-white/[0.025]">
                    <th className="px-4 py-2.5 align-bottom font-semibold text-[var(--ink-soft)]">
                      Élément de la fiche
                    </th>
                    <th className="w-36 px-3 py-2.5 text-center font-semibold text-[var(--ink-soft)]">
                      <span className="block leading-tight">
                        Fournisseur{' '}
                        <span className="text-[10.5px] font-normal text-[var(--muted)] tabular-nums">
                          ({supDraftCount}/{SHAREABLE_SECTIONS.length})
                        </span>
                      </span>
                      <span className="mt-1.5 inline-flex items-center justify-center gap-1.5">
                        <ToggleSwitch
                          checked={supAllOn}
                          label="Tout activer pour le fournisseur"
                          onChange={toggleAllDraftSupplier}
                        />
                        <span className="text-[10.5px] font-medium text-[var(--muted)] whitespace-nowrap">
                          Tout
                        </span>
                      </span>
                    </th>
                    <th className="w-36 px-3 py-2.5 text-center font-semibold text-[var(--ink-soft)]">
                      <span className="block leading-tight">
                        Transitaire{' '}
                        <span className="text-[10.5px] font-normal text-[var(--muted)] tabular-nums">
                          ({fwdDraftCount}/{SHAREABLE_SECTIONS.length})
                        </span>
                      </span>
                      <span className="mt-1.5 inline-flex items-center justify-center gap-1.5">
                        <ToggleSwitch
                          checked={fwdAllOn}
                          label="Tout activer pour le transitaire"
                          onChange={toggleAllDraftForwarder}
                        />
                        <span className="text-[10.5px] font-medium text-[var(--muted)] whitespace-nowrap">
                          Tout
                        </span>
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {SHAREABLE_SECTIONS.map((section) => (
                    <tr
                      key={section.key}
                      className="transition-colors hover:bg-slate-900/[0.015] dark:hover:bg-white/[0.018]"
                    >
                      <td className="px-4 py-2.5">
                        <p className="text-[12.5px] font-medium leading-snug text-[var(--ink)]">
                          {section.label}
                        </p>
                        {section.note && (() => {
                          const isDefaultOffSection =
                            section.key === 'clientIdentity' || section.key === 'purchasePriceHT';
                          let noteText = section.note;
                          let noteTone = 'text-[var(--muted)]';
                          if (isDefaultOffSection) {
                            const supOn = draftSupPerms[section.key];
                            const fwdOn = draftFwdPerms[section.key];
                            if (supOn && fwdOn) {
                              noteText = 'Désactivé par défaut · actuellement activé (fournisseur et transitaire)';
                              noteTone = 'text-amber-700 dark:text-[#f3ad66]';
                            } else if (supOn) {
                              noteText = 'Désactivé par défaut · actuellement activé (fournisseur)';
                              noteTone = 'text-amber-700 dark:text-[#f3ad66]';
                            } else if (fwdOn) {
                              noteText = 'Désactivé par défaut · actuellement activé (transitaire)';
                              noteTone = 'text-amber-700 dark:text-[#f3ad66]';
                            } else {
                              noteText = 'Désactivé par défaut · actuellement désactivé';
                            }
                          }
                          return (
                            <p className={`mt-0.5 text-[11px] leading-snug ${noteTone}`}>
                              {noteText}
                            </p>
                          );
                        })()}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <div className="inline-flex justify-center">
                          <ToggleSwitch
                            checked={draftSupPerms[section.key]}
                            label={`${section.shortLabel} pour le fournisseur`}
                            onChange={(val) => toggleDraftSection('supplier', section.key, val)}
                          />
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <div className="inline-flex justify-center">
                          <ToggleSwitch
                            checked={draftFwdPerms[section.key]}
                            label={`${section.shortLabel} pour le transitaire`}
                            onChange={(val) => toggleDraftSection('forwarder', section.key, val)}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {defaultPermissions?.updatedAt && (
              <p className="text-[11px] text-[var(--muted)]">
                Dernière sauvegarde serveur par{' '}
                <span className="font-medium text-[var(--ink-soft)]">
                  {defaultPermissions.updatedBy || 'Administrateur'}
                </span>
                {permsDirty ? ' · Modifications non enregistrées' : ' · Synchronisé'}
              </p>
            )}
          </div>
        )}
      </div>
    </SlideOver>
  );
}
