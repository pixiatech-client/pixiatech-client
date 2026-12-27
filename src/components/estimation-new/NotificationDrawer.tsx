'use client';

import {Bell, CheckCheck} from 'lucide-react';
import {
  NOTIFICATION_CHANNEL_LABELS,
  type AppNotification,
} from '@/lib/estimation-new/types/estimation';
import {formatDateTime} from '@/lib/estimation-new/utils/calculations';
import {SlideOver} from './SlideOver';

interface NotificationDrawerProps {
  open: boolean;
  notifications: AppNotification[];
  scopeLabel: string;
  onClose: () => void;
  onMarkAllRead: () => void;
  onSelectNotification: (notification: AppNotification) => void;
}

export function NotificationDrawer({
  open,
  notifications,
  scopeLabel,
  onClose,
  onMarkAllRead,
  onSelectNotification,
}: NotificationDrawerProps) {
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <SlideOver
      open={open}
      onClose={onClose}
      size="md"
      title={`Notifications${unreadCount > 0 ? ` (${unreadCount})` : ''}`}
      subtitle={`Filtrées pour : ${scopeLabel}`}
      headerExtra={
        unreadCount > 0 ? (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--accent)] hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.06]"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Tout lire
          </button>
        ) : undefined
      }
      footer={
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="obs-btn rounded-full px-4 py-2 text-xs font-medium"
          >
            Fermer
          </button>
        </div>
      }
    >
      {notifications.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-14 text-center text-xs text-[var(--muted)]">
          <Bell className="mb-2 h-6 w-6 opacity-40" />
          Aucune notification pour ce profil.
        </div>
      ) : (
        <div className="divide-y divide-[var(--line)]">
          {notifications.map((ntf) => (
            <button
              key={ntf.id}
              type="button"
              onClick={() => onSelectNotification(ntf)}
              className={`block w-full py-3.5 text-left transition-colors hover:bg-[var(--row-hover)] ${
                !ntf.read ? 'opacity-100' : 'opacity-75'
              }`}
            >
              <div className="flex items-start gap-2.5 px-1">
                <span
                  className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                    !ntf.read ? 'bg-[var(--accent)]' : 'bg-transparent'
                  }`}
                />
                <div className="min-w-0 flex-1 text-xs">
                  <p className="font-semibold text-[var(--ink)]">{ntf.title}</p>
                  <p className="mt-0.5 text-[var(--ink-soft)]">{ntf.body}</p>
                  <p className="mt-1 text-[11px] text-[var(--muted)]">
                    {formatDateTime(ntf.createdAt)} ·{' '}
                    {ntf.channels.map((c) => NOTIFICATION_CHANNEL_LABELS[c]).join(' · ')}
                  </p>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </SlideOver>
  );
}
