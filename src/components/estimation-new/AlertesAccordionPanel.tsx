'use client';

import {
  AlertTriangle,
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  Mail,
  MessageSquare,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {useMemo, useState, type ComponentType} from 'react';
import {
  NOTIFICATION_CHANNEL_LABELS,
  type NotificationChannel,
  type NotificationEventType,
  type PixiaTechSettings,
} from '@/lib/estimation-new/types/estimation';
import {
  DEFAULT_RECOMMENDED_NOTIFICATION_EVENTS,
  NOTIFICATION_GROUPS,
  RECOMMENDED_TRACKING_STAGE_KEYS,
  type NotificationGroupDef,
  type NotificationRecipientBadge,
} from '@/lib/estimation-new/shared/notificationCatalog';
import {TRACKING_STAGES_FOR_NOTIFY} from '@/lib/estimation-new/shared/logistics';
import {getChannelsForEvent} from '@/lib/estimation-new/utils/notificationTemplates';
import {OptionHelpTip, SectionHelpButton} from './HelpTooltip';

const ALL_CHANNELS: NotificationChannel[] = ['email', 'sms', 'app'];

const CHANNEL_ICONS: Record<NotificationChannel, ComponentType<{className?: string}>> = {
  email: Mail,
  sms: MessageSquare,
  app: Bell,
};

const RECIPIENT_BADGE_CLASS: Record<NotificationRecipientBadge, string> = {
  Client:
    'border-sky-500/25 bg-sky-500/10 text-sky-700 dark:border-[#6ecbff]/30 dark:bg-[#6ecbff]/12 dark:text-[#9be0ff]',
  Commercial:
    'border-violet-500/25 bg-violet-500/10 text-violet-700 dark:border-violet-400/30 dark:bg-violet-400/12 dark:text-violet-200',
  'Admin en copie':
    'border-amber-500/30 bg-amber-500/12 text-amber-800 dark:border-[#f3ad66]/35 dark:bg-[#f3ad66]/14 dark:text-[#f7c894]',
  Entrepôt:
    'border-indigo-500/25 bg-indigo-500/10 text-indigo-800 dark:border-indigo-400/30 dark:bg-indigo-400/12 dark:text-indigo-200',
  Fournisseur:
    'border-orange-500/25 bg-orange-500/10 text-orange-800 dark:border-orange-400/30 dark:bg-orange-400/12 dark:text-orange-200',
  Transitaire:
    'border-teal-500/25 bg-teal-500/10 text-teal-800 dark:border-teal-400/30 dark:bg-teal-400/12 dark:text-teal-200',
};

interface AlertesAccordionPanelProps {
  settings: PixiaTechSettings;
  onChange: (next: PixiaTechSettings) => void;
  onToggleChannel: (eventId: string, isCustom: boolean, channel: NotificationChannel) => void;
  onEditTemplate: (ev: {id: string; label: string; isCustom: boolean}) => void;
  onDeleteCustomEvent: (id: string) => void;
  onCreateCustomEvent: (label: string) => void;
}

export function AlertesAccordionPanel({
  settings,
  onChange,
  onToggleChannel,
  onEditTemplate,
  onDeleteCustomEvent,
  onCreateCustomEvent,
}: AlertesAccordionPanelProps) {
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set());
  const [editingRecommended, setEditingRecommended] = useState(false);
  const [addingEvent, setAddingEvent] = useState(false);
  const [newEventLabel, setNewEventLabel] = useState('');
  const [pendingSmsConfirm, setPendingSmsConfirm] = useState<{
    message: string;
    onConfirm: () => void;
  } | null>(null);

  const recommendedSet = useMemo(() => {
    const list =
      settings.recommendedNotificationEvents ?? [...DEFAULT_RECOMMENDED_NOTIFICATION_EVENTS];
    return new Set(list);
  }, [settings.recommendedNotificationEvents]);

  const recommendedStageSet = useMemo(
    () => new Set<string>(RECOMMENDED_TRACKING_STAGE_KEYS),
    [],
  );

  const customEvents = settings.customNotificationEvents ?? [];

  const allBuiltInEvents = useMemo(
    () => NOTIFICATION_GROUPS.flatMap((g) => g.events),
    [],
  );

  // Live counters
  const stats = useMemo(() => {
    const allIds: {id: string; isCustom: boolean}[] = [
      ...allBuiltInEvents.map((e) => ({id: e.id, isCustom: false})),
      ...customEvents.map((e) => ({id: e.id, isCustom: true})),
    ];
    const totalCells = allIds.length * ALL_CHANNELS.length;
    const byChannel: Record<NotificationChannel, number> = {email: 0, sms: 0, app: 0};
    let activeCells = 0;

    for (const item of allIds) {
      const chs = getChannelsForEvent(settings, item.id, item.isCustom);
      for (const ch of ALL_CHANNELS) {
        if (chs.includes(ch)) {
          activeCells++;
          byChannel[ch]++;
        }
      }
    }

    return {
      totalEvents: allIds.length,
      totalCells,
      activeCells,
      disabledCells: totalCells - activeCells,
      byChannel,
    };
  }, [allBuiltInEvents, customEvents, settings]);

  const trackingSelectedCount = useMemo(() => {
    return TRACKING_STAGES_FOR_NOTIFY.filter(
      (s) => settings.trackingStageNotify?.[s.key] ?? s.defaultNotify,
    ).length;
  }, [settings.trackingStageNotify]);

  const toggleGroupOpen = (groupId: string) => {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  const toggleRecommended = (eventId: string) => {
    const next = new Set(recommendedSet);
    if (next.has(eventId)) next.delete(eventId);
    else next.add(eventId);
    onChange({
      ...settings,
      recommendedNotificationEvents: Array.from(next),
    });
  };

  const applyChannelToAll = (channel: NotificationChannel, enable: boolean) => {
    const exec = () => {
      const nextBuiltIn = {...settings.channelsByEvent} as Record<
        NotificationEventType,
        NotificationChannel[]
      >;
      for (const ev of allBuiltInEvents) {
        const cur = getChannelsForEvent(settings, ev.id, false);
        const set = new Set(cur);
        if (enable) set.add(channel);
        else set.delete(channel);
        nextBuiltIn[ev.id as NotificationEventType] = Array.from(set);
      }
      const nextCustom = {...(settings.channelsByCustomEvent ?? {})};
      for (const ev of customEvents) {
        const cur = getChannelsForEvent(settings, ev.id, true);
        const set = new Set(cur);
        if (enable) set.add(channel);
        else set.delete(channel);
        nextCustom[ev.id] = Array.from(set);
      }
      onChange({
        ...settings,
        channelsByEvent: nextBuiltIn,
        channelsByCustomEvent: nextCustom,
      });
    };

    if (enable && channel === 'sms') {
      setPendingSmsConfirm({
        message: 'Chaque SMS est facturé. Confirmer ?',
        onConfirm: exec,
      });
      return;
    }
    exec();
  };

  const applyGlobalAll = (enable: boolean) => {
    const exec = () => {
      const value: NotificationChannel[] = enable ? ['email', 'sms', 'app'] : [];
      const nextBuiltIn = {...settings.channelsByEvent} as Record<
        NotificationEventType,
        NotificationChannel[]
      >;
      for (const ev of allBuiltInEvents) {
        nextBuiltIn[ev.id as NotificationEventType] = [...value];
      }
      const nextCustom = {...(settings.channelsByCustomEvent ?? {})};
      for (const ev of customEvents) {
        nextCustom[ev.id] = [...value];
      }
      onChange({
        ...settings,
        channelsByEvent: nextBuiltIn,
        channelsByCustomEvent: nextCustom,
      });
    };

    if (enable) {
      setPendingSmsConfirm({
        message: 'Chaque SMS est facturé. Confirmer ?',
        onConfirm: exec,
      });
      return;
    }
    exec();
  };

  const applyGroupAll = (group: NotificationGroupDef, enable: boolean) => {
    const exec = () => {
      const value: NotificationChannel[] = enable ? ['email', 'sms', 'app'] : [];
      const nextBuiltIn = {...settings.channelsByEvent} as Record<
        NotificationEventType,
        NotificationChannel[]
      >;
      for (const ev of group.events) {
        nextBuiltIn[ev.id as NotificationEventType] = [...value];
      }
      onChange({
        ...settings,
        channelsByEvent: nextBuiltIn,
      });
    };

    if (enable) {
      setPendingSmsConfirm({
        message: 'Chaque SMS est facturé. Confirmer ?',
        onConfirm: exec,
      });
      return;
    }
    exec();
  };

  const handleSubmitCustom = () => {
    const trimmed = newEventLabel.trim();
    if (!trimmed) return;
    onCreateCustomEvent(trimmed);
    setNewEventLabel('');
    setAddingEvent(false);
  };

  return (
    <div className="space-y-4">
      {/* Global summary & bulk toolbar */}
      <div className="space-y-3 rounded-2xl border border-[var(--line)] bg-slate-900/[0.02] p-3.5 dark:bg-white/[0.025]">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[12px] font-semibold text-[var(--ink)] tabular-nums">
              {stats.activeCells} actives sur {stats.totalCells}
            </span>
            <span className="rounded-full border border-[var(--line)] bg-white/60 px-2 py-0.5 text-[10.5px] font-medium text-[var(--muted)] tabular-nums dark:bg-white/[0.04]">
              {stats.disabledCells} désactivées
            </span>
            <OptionHelpTip helpKey="alertes.bulk_all" />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setEditingRecommended((prev) => !prev)}
              className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition-colors ${
                editingRecommended
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'border-[var(--line)] bg-white/50 text-[var(--muted)] hover:text-[var(--ink)] dark:bg-white/[0.03]'
              }`}
            >
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              <span>{editingRecommended ? 'Terminer conseillés' : 'Modifier conseillés'}</span>
            </button>
            <OptionHelpTip helpKey="alertes.toggle_recommended_mode" />
            <button
              type="button"
              onClick={() => applyGlobalAll(true)}
              className="obs-btn h-7 rounded-full px-2.5 text-[11px] font-medium"
            >
              Tout activer
            </button>
            <button
              type="button"
              onClick={() => applyGlobalAll(false)}
              className="obs-btn h-7 rounded-full px-2.5 text-[11px] font-medium"
            >
              Tout couper
            </button>
          </div>
        </div>

        {/* Per-channel live counters + column bulk buttons */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {ALL_CHANNELS.map((ch) => {
            const Icon = CHANNEL_ICONS[ch];
            const isSms = ch === 'sms';
            const count = stats.byChannel[ch];
            return (
              <div
                key={ch}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                  isSms
                    ? 'border-amber-500/40 bg-amber-500/[0.08] dark:border-[#f3ad66]/40 dark:bg-[#f3ad66]/[0.09]'
                    : 'border-[var(--line)] bg-white/55 dark:bg-white/[0.03]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Icon
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isSms ? 'text-amber-600 dark:text-[#f3ad66]' : 'text-[var(--muted)]'
                      }`}
                      aria-hidden="true"
                    />
                    <span
                      className={`text-[12px] font-semibold ${
                        isSms ? 'text-amber-800 dark:text-[#f7c894]' : 'text-[var(--ink-soft)]'
                      }`}
                    >
                      {NOTIFICATION_CHANNEL_LABELS[ch]}
                    </span>
                    {isSms && <OptionHelpTip helpKey="alertes.sms_cost" />}
                  </div>
                  <p
                    className={`mt-0.5 font-mono text-[10.5px] tabular-nums ${
                      isSms ? 'text-amber-700 dark:text-[#f3ad66]' : 'text-[var(--muted)]'
                    }`}
                  >
                    {count} / {stats.totalEvents} actives
                    {isSms ? ' · coût unitaire' : ''}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col gap-1">
                  <button
                    type="button"
                    onClick={() => applyChannelToAll(ch, true)}
                    className={`rounded-md border px-1.5 py-0.5 text-[9.5px] font-semibold transition-colors ${
                      isSms
                        ? 'border-amber-500/35 bg-amber-500/15 text-amber-800 hover:bg-amber-500/25 dark:text-[#f7c894]'
                        : 'border-[var(--line)] bg-white/60 text-[var(--ink-soft)] hover:border-[var(--accent)]/40 dark:bg-white/[0.05]'
                    }`}
                  >
                    Tout activer
                  </button>
                  <button
                    type="button"
                    onClick={() => applyChannelToAll(ch, false)}
                    className="rounded-md border border-[var(--line)] px-1.5 py-0.5 text-[9.5px] font-medium text-[var(--muted)] transition-colors hover:text-[var(--ink)]"
                  >
                    Tout couper
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Info strip explaining green marker & SMTP/Firebase */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-2.5 text-[10.5px] text-[var(--muted)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
            <span>
              Carte verte = <strong className="font-semibold text-emerald-700 dark:text-emerald-300">conseillé</strong> (ne coche rien automatiquement)
            </span>
            <OptionHelpTip helpKey="alertes.recommended_badge" />
          </span>
          <span>Tout est désactivé par défaut · E-mail SMTP · SMS facturés · App prêt pour push</span>
        </div>
      </div>

      {/* 12 Collapsible Accordion Groups */}
      <div className="space-y-2.5">
        {NOTIFICATION_GROUPS.map((group) => {
          const isOpen = openGroups.has(group.id);
          const groupTotalCells = group.events.length * ALL_CHANNELS.length;
          const groupActiveCells = group.events.reduce((sum, ev) => {
            const chs = getChannelsForEvent(settings, ev.id, false);
            return sum + ALL_CHANNELS.filter((ch) => chs.includes(ch)).length;
          }, 0);
          const groupRecommendedCount = group.events.filter((ev) =>
            recommendedSet.has(ev.id),
          ).length;

          return (
            <section
              key={group.id}
              className="overflow-hidden rounded-2xl border border-[var(--line)] bg-white/45 transition-colors dark:bg-white/[0.02]"
            >
              {/* Accordion Header */}
              <div
                onClick={() => toggleGroupOpen(group.id)}
                className="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-3.5 py-3 transition-colors hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.025]"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-slate-900/[0.03] text-[var(--muted)] dark:bg-white/[0.04]">
                    {isOpen ? (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[10.5px] font-semibold text-[var(--muted)]">
                        G{group.number}
                      </span>
                      <h4 className="text-[13px] font-semibold text-[var(--ink)]">{group.title}</h4>
                      <SectionHelpButton helpKey={group.helpKey} />
                    </div>
                    {isOpen && (
                      <p className="mt-0.5 text-[11px] text-[var(--muted)]">{group.description}</p>
                    )}
                  </div>
                </div>

                <div
                  className="flex flex-wrap items-center gap-1.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className="rounded-full border border-[var(--line)] bg-white/60 px-2 py-0.5 font-mono text-[10.5px] font-medium text-[var(--ink-soft)] tabular-nums dark:bg-white/[0.04]">
                    {groupActiveCells} / {groupTotalCells} actives
                  </span>
                  {groupRecommendedCount > 0 && (
                    <span className="rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 tabular-nums dark:text-emerald-300">
                      {groupRecommendedCount} conseillé{groupRecommendedCount > 1 ? 's' : ''}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => applyGroupAll(group, true)}
                    className="rounded-full border border-[var(--line)] px-2 py-0.5 text-[10px] font-medium text-[var(--ink-soft)] hover:border-[var(--accent)]/40 hover:text-[var(--ink)]"
                  >
                    Tout activer
                  </button>
                  <button
                    type="button"
                    onClick={() => applyGroupAll(group, false)}
                    className="rounded-full border border-[var(--line)] px-2 py-0.5 text-[10px] font-medium text-[var(--muted)] hover:text-[var(--ink)]"
                  >
                    Tout couper
                  </button>
                </div>
              </div>

              {/* Accordion Body */}
              {isOpen && (
                <div className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
                  {group.events.map((ev) => {
                    const active = getChannelsForEvent(settings, ev.id, false);
                    const isRecommended = recommendedSet.has(ev.id);
                    const hasCustomTemplate = Boolean(
                      settings.notificationTemplates?.[ev.id] &&
                        Object.keys(settings.notificationTemplates[ev.id] ?? {}).length > 0,
                    );

                    return (
                      <div key={ev.id}>
                        <div
                          className={`flex flex-col gap-2.5 px-3.5 py-2.5 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                            isRecommended
                              ? 'bg-emerald-500/[0.06] dark:bg-emerald-500/[0.08]'
                              : 'hover:bg-slate-900/[0.015] dark:hover:bg-white/[0.018]'
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[12.5px] font-medium text-[var(--ink-soft)]">
                                {ev.label}
                              </span>
                              {editingRecommended ? (
                                <button
                                  type="button"
                                  onClick={() => toggleRecommended(ev.id)}
                                  className={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-semibold transition-colors ${
                                    isRecommended
                                      ? 'border-emerald-500/45 bg-emerald-500/18 text-emerald-700 dark:text-emerald-300'
                                      : 'border-[var(--line)] bg-white/40 text-[var(--muted)] hover:border-emerald-500/40 dark:bg-white/[0.03]'
                                  }`}
                                >
                                  {isRecommended ? '✓ conseillé' : '+ conseillé'}
                                </button>
                              ) : (
                                isRecommended && (
                                  <span className="rounded-full border border-emerald-500/35 bg-emerald-500/14 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                                    conseillé
                                  </span>
                                )
                              )}
                              {hasCustomTemplate && (
                                <span
                                  title="Message personnalisé"
                                  className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
                                />
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1">
                              {ev.recipients.map((rec) => (
                                <span
                                  key={rec}
                                  className={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-medium ${RECIPIENT_BADGE_CLASS[rec]}`}
                                >
                                  {rec}
                                </span>
                              ))}
                              {ev.note && (
                                <span className="text-[10.5px] text-[var(--muted)]">
                                  · {ev.note}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            {ALL_CHANNELS.map((ch) => {
                              const enabled = active.includes(ch);
                              const ChIcon = CHANNEL_ICONS[ch];
                              const isSms = ch === 'sms';
                              return (
                                <button
                                  key={ch}
                                  type="button"
                                  role="checkbox"
                                  aria-checked={enabled}
                                  aria-label={`${NOTIFICATION_CHANNEL_LABELS[ch]} — ${ev.label}`}
                                  title={`${NOTIFICATION_CHANNEL_LABELS[ch]}${isSms ? ' (facturé à l’unité)' : ''}`}
                                  onClick={() => onToggleChannel(ev.id, false, ch)}
                                  className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[10.5px] font-medium transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                                    enabled
                                      ? isSms
                                        ? 'border-amber-500/50 bg-amber-500/18 text-amber-800 dark:border-[#f3ad66]/55 dark:bg-[#f3ad66]/20 dark:text-[#f7c894]'
                                        : 'border-[var(--accent)]/45 bg-[var(--accent)]/[0.15] text-[var(--accent)]'
                                      : 'border-[var(--line)] bg-white/40 text-[var(--muted)] hover:border-[var(--line-strong)] dark:bg-white/[0.02]'
                                  }`}
                                >
                                  {enabled ? (
                                    <Check className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />
                                  ) : (
                                    <ChIcon className="h-3 w-3 opacity-65" aria-hidden="true" />
                                  )}
                                  <span className="hidden sm:inline">
                                    {NOTIFICATION_CHANNEL_LABELS[ch]}
                                  </span>
                                </button>
                              );
                            })}
                            <button
                              type="button"
                              title="Modifier les messages"
                              aria-label={`Modifier les messages — ${ev.label}`}
                              onClick={() =>
                                onEditTemplate({id: ev.id, label: ev.label, isCustom: false})
                              }
                              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--muted)] transition-colors hover:bg-slate-900/[0.06] hover:text-[var(--ink)] dark:hover:bg-white/[0.08]"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        {/* Group 5 anti-spam parcel tracking block right under "Nouvelle étape de suivi colis" */}
                        {group.id === 'expedition_livraison' && ev.id === 'etape_suivi' && (
                          <div className="border-t border-[var(--line)] bg-slate-900/[0.02] px-3.5 py-3 dark:bg-white/[0.02]">
                            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <p className="text-[12px] font-semibold text-[var(--ink)]">
                                  Étapes de suivi envoyées au client (anti-spam)
                                </p>
                                <OptionHelpTip helpKey="alertes.tracking_stages" />
                              </div>
                              <span className="rounded-full border border-[var(--line)] bg-white/60 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--ink-soft)] tabular-nums dark:bg-white/[0.04]">
                                {trackingSelectedCount} étapes sur {TRACKING_STAGES_FOR_NOTIFY.length}
                              </span>
                            </div>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {TRACKING_STAGES_FOR_NOTIFY.map((stage) => {
                                const checked =
                                  settings.trackingStageNotify?.[stage.key] ?? stage.defaultNotify;
                                const isRecommendedStage = recommendedStageSet.has(stage.key);
                                return (
                                  <label
                                    key={stage.key}
                                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2 transition-colors ${
                                      isRecommendedStage
                                        ? 'border-emerald-500/40 bg-emerald-500/[0.09] hover:border-emerald-500/60 dark:border-emerald-400/35 dark:bg-emerald-500/[0.11]'
                                        : 'border-[var(--line)] bg-white/40 hover:border-[var(--line-strong)] dark:bg-white/[0.02]'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={(e) =>
                                        onChange({
                                          ...settings,
                                          trackingStageNotify: {
                                            ...(settings.trackingStageNotify ?? {}),
                                            [stage.key]: e.target.checked,
                                          },
                                        })
                                      }
                                      className="mt-0.5 h-3.5 w-3.5 rounded accent-[var(--accent)]"
                                    />
                                    <span className="min-w-0 flex-1">
                                      <span className="flex flex-wrap items-center gap-1.5 text-[12px] font-medium text-[var(--ink-soft)]">
                                        <span>{stage.label}</span>
                                        {isRecommendedStage && (
                                          <span className="rounded-full bg-emerald-500/18 px-1.5 py-0.2 text-[9px] font-semibold text-emerald-700 dark:text-emerald-300">
                                            conseillé
                                          </span>
                                        )}
                                      </span>
                                      <span className="block text-[10.5px] text-[var(--muted)]">
                                        {stage.description}
                                      </span>
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Custom Events */}
      {customEvents.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-white/40 dark:bg-white/[0.02]">
          <div className="border-b border-[var(--line)] px-3.5 py-2 text-[11.5px] font-semibold text-[var(--ink-soft)]">
            Événements personnalisés ({customEvents.length})
          </div>
          <div className="divide-y divide-[var(--line)]">
            {customEvents.map((ev) => {
              const active = getChannelsForEvent(settings, ev.id, true);
              return (
                <div
                  key={ev.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                >
                  <span className="text-[12.5px] font-medium text-[var(--ink-soft)]">
                    {ev.label}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {ALL_CHANNELS.map((ch) => {
                      const enabled = active.includes(ch);
                      return (
                        <button
                          key={ch}
                          type="button"
                          role="checkbox"
                          aria-checked={enabled}
                          onClick={() => onToggleChannel(ev.id, true, ch)}
                          className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[10.5px] font-medium ${
                            enabled
                              ? 'border-[var(--accent)]/45 bg-[var(--accent)]/[0.15] text-[var(--accent)]'
                              : 'border-[var(--line)] text-[var(--muted)]'
                          }`}
                        >
                          <span>{NOTIFICATION_CHANNEL_LABELS[ch]}</span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => onEditTemplate({id: ev.id, label: ev.label, isCustom: true})}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-slate-900/[0.06] hover:text-[var(--ink)] dark:hover:bg-white/[0.08]"
                      aria-label={`Modifier ${ev.label}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCustomEvent(ev.id)}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-rose-500/12 hover:text-rose-700 dark:hover:text-[#ff7a8a]"
                      aria-label={`Supprimer ${ev.label}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Add custom event control */}
      {addingEvent ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--line)] bg-slate-900/[0.02] p-2.5 dark:bg-white/[0.025]">
          <input
            type="text"
            maxLength={80}
            autoFocus
            value={newEventLabel}
            onChange={(e) => setNewEventLabel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSubmitCustom();
              if (e.key === 'Escape') {
                setAddingEvent(false);
                setNewEventLabel('');
              }
            }}
            placeholder="Nom de l’événement (ex. : Relance devis important)"
            className="obs-input min-w-[200px] flex-1 rounded-lg px-3 py-1.5 text-xs"
          />
          <button
            type="button"
            disabled={!newEventLabel.trim()}
            onClick={handleSubmitCustom}
            className="obs-btn-primary rounded-full px-3.5 py-1.5 text-xs font-semibold disabled:opacity-45"
          >
            Ajouter
          </button>
          <button
            type="button"
            onClick={() => {
              setAddingEvent(false);
              setNewEventLabel('');
            }}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--muted)] hover:bg-slate-900/[0.06] hover:text-[var(--ink)] dark:hover:bg-white/[0.08]"
            aria-label="Annuler"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setAddingEvent(true)}
            className="obs-btn h-8 rounded-full px-3.5 text-xs font-medium"
          >
            <Plus className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            <span>Ajouter un événement</span>
          </button>
          <span className="text-[11px] text-[var(--muted)]">
            Cliquez sur le stylo à droite d’une ligne pour personnaliser ses messages.
          </span>
        </div>
      )}

      {/* In-app SMS cost confirmation modal */}
      {pendingSmsConfirm && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
          onClick={() => setPendingSmsConfirm(null)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label="Confirmation d’activation des SMS"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-amber-500/40 bg-[var(--panel-top)] p-5 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-500/35 bg-amber-500/12 text-amber-600 dark:text-[#f3ad66]">
                <AlertTriangle className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <div>
                <h4 className="text-[14px] font-semibold text-[var(--ink)]">
                  Activation des SMS
                </h4>
                <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--ink-soft)]">
                  {pendingSmsConfirm.message}
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingSmsConfirm(null)}
                className="obs-btn rounded-full px-3.5 py-1.5 text-xs font-medium"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => {
                  const fn = pendingSmsConfirm.onConfirm;
                  setPendingSmsConfirm(null);
                  fn();
                }}
                className="rounded-full bg-amber-500 px-4 py-1.5 text-xs font-semibold text-[#0b0d14] transition-colors hover:bg-amber-400"
              >
                Confirmer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
