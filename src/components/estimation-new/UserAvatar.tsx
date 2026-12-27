'use client';

import {User} from 'lucide-react';
import {useEffect, useState, type CSSProperties} from 'react';
import {ACTORS, SUPPLIERS} from '@/lib/estimation-new/catalog';
import {FORWARDERS} from '@/lib/estimation-new/shared/forwarders';
import type {Customer} from '@/lib/estimation-new/types/estimation';
import {getAvatarGradient, getInitials} from './RichSelect';

export type UserAvatarSize = 'xs' | 'sm' | 'md' | 'lg';

const AVATAR_SIZE_CLASSES: Record<UserAvatarSize, string> = {
  xs: 'h-4 w-4 text-[8px]',
  sm: 'h-6 w-6 text-[9.5px]',
  md: 'h-8 w-8 text-[10.5px]',
  lg: 'h-9 w-9 text-[11.5px]',
};

const KNOWN_AVATAR_BY_NAME = new Map<string, string>();
const KNOWN_INITIALS_BY_NAME = new Map<string, string>();

function registerKnown(name?: string, avatarUrl?: string, initials?: string) {
  const key = name?.trim().toLowerCase();
  if (!key) return;
  if (avatarUrl && !KNOWN_AVATAR_BY_NAME.has(key)) {
    KNOWN_AVATAR_BY_NAME.set(key, avatarUrl);
  }
  if (initials && !KNOWN_INITIALS_BY_NAME.has(key)) {
    KNOWN_INITIALS_BY_NAME.set(key, initials);
  }
}

for (const actor of Object.values(ACTORS)) {
  registerKnown(actor.name, actor.avatarUrl, actor.initials);
}
for (const sup of SUPPLIERS) {
  registerKnown(sup.name, sup.avatarUrl);
  registerKnown(sup.contactName, sup.avatarUrl);
}
for (const fwd of FORWARDERS) {
  registerKnown(fwd.name, fwd.avatarUrl);
  registerKnown(fwd.contactName, fwd.avatarUrl);
}

// Dynamic registry for customers loaded at runtime so any view can resolve a customer photo by name/id.
const DYNAMIC_AVATAR_BY_NAME = new Map<string, string>();
const DYNAMIC_AVATAR_BY_ID = new Map<string, string>();

export function syncCustomerAvatars(customers: Customer[]) {
  DYNAMIC_AVATAR_BY_NAME.clear();
  DYNAMIC_AVATAR_BY_ID.clear();
  for (const cus of customers) {
    if (!cus.avatarUrl) continue;
    DYNAMIC_AVATAR_BY_ID.set(cus.id, cus.avatarUrl);
    if (cus.name.trim()) DYNAMIC_AVATAR_BY_NAME.set(cus.name.trim().toLowerCase(), cus.avatarUrl);
    if (cus.company.trim()) {
      DYNAMIC_AVATAR_BY_NAME.set(cus.company.trim().toLowerCase(), cus.avatarUrl);
    }
  }
}

export function resolveUserAvatarUrl(params: {
  src?: string;
  name?: string;
  customerId?: string;
}): string | undefined {
  if (params.src) return params.src;
  if (params.customerId) {
    const byId = DYNAMIC_AVATAR_BY_ID.get(params.customerId);
    if (byId) return byId;
  }
  const key = params.name?.trim().toLowerCase();
  if (!key) return undefined;
  return DYNAMIC_AVATAR_BY_NAME.get(key) ?? KNOWN_AVATAR_BY_NAME.get(key);
}

export interface UserAvatarProps {
  name: string;
  src?: string;
  customerId?: string;
  initials?: string;
  seed?: string;
  size?: UserAvatarSize;
  ring?: boolean;
  muted?: boolean;
  title?: string;
  className?: string;
}

/**
 * Shared profile avatar used everywhere a user, client, rep, logistics agent,
 * supplier, or forwarder name appears. Displays the profile photo when available,
 * otherwise renders pastel-gradient initials matching the table badges.
 */
export function UserAvatar({
  name,
  src,
  customerId,
  initials,
  seed,
  size = 'sm',
  ring = false,
  muted = false,
  title,
  className = '',
}: UserAvatarProps) {
  const resolvedSrc = resolveUserAvatarUrl({src, name, customerId});
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [resolvedSrc]);

  const sizeClass = AVATAR_SIZE_CLASSES[size];
  const ringClass = ring
    ? 'ring-4 ring-[var(--panel-top)]'
    : 'ring-1 ring-slate-900/10 dark:ring-white/15';

  if (resolvedSrc && !failed) {
    return (
      <span
        title={title ?? name}
        className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/10 ${sizeClass} ${ringClass} ${className}`}
      >
        <img
          src={resolvedSrc}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      </span>
    );
  }

  if (muted) {
    return (
      <span
        aria-hidden="true"
        title={title ?? name}
        className={`inline-flex shrink-0 items-center justify-center rounded-full border border-dashed border-slate-900/20 bg-slate-900/[0.04] text-[var(--muted)] dark:border-white/20 dark:bg-white/[0.05] ${sizeClass} ${className}`}
      >
        <User className="h-[58%] w-[58%]" strokeWidth={1.9} />
      </span>
    );
  }

  const label = name?.trim() || 'PX';
  const [a1, a2] = getAvatarGradient(seed || label);
  const style: CSSProperties = {
    background: `linear-gradient(135deg, ${a1}, ${a2})`,
  };
  const displayInitials =
    initials || KNOWN_INITIALS_BY_NAME.get(label.toLowerCase()) || getInitials(label);

  return (
    <span
      aria-hidden="true"
      title={title ?? name}
      style={style}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold tracking-tight text-[#12131a] ${sizeClass} ${ringClass} ${className}`}
    >
      {displayInitials}
    </span>
  );
}
