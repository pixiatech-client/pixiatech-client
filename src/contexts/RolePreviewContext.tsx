'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useUser } from '@/firebase';
import type { AssistanceSessionInfo, AssistanceTargetType } from '@/lib/assistance-session';
import {
  getActiveAssistanceSessionAction,
  startAssistanceSessionAction,
  stopAssistanceSessionAction,
} from '@/app/admin/actions';

export type PreviewSpaceRole = 'admin' | 'fournisseur' | 'commercial' | 'user';

const STORAGE_KEY = 'pixiatech_admin_role_preview';
const ASSISTANCE_FLAG_KEY = 'pixia_assistance_active';

interface RolePreviewContextValue {
  /** Raw authenticated role from userProfile (never mutated) */
  realRole: string | undefined;
  /** True only when the authenticated user is genuinely an admin */
  canPreviewSpaces: boolean;
  /** Selected preview space (null or 'admin' = normal admin view) */
  previewRole: PreviewSpaceRole | null;
  /** True when an admin is currently previewing a non-admin space */
  isPreviewActive: boolean;
  /** Effective UI role inside /admin ('admin' | 'fournisseur' | 'commercial') */
  effectiveAdminRole: 'admin' | 'fournisseur' | 'commercial' | undefined;
  /** Active server-verified assistance session on a specific target account */
  assistanceSession: AssistanceSessionInfo | null;
  /** True when switching assistance session */
  isAssistanceLoading: boolean;
  /** Switch preview space and navigate to its real interface */
  switchPreviewSpace: (role: PreviewSpaceRole) => void;
  /** Start server-verified assistance session on a specific user/client account */
  startAssistance: (targetId: string, targetType: AssistanceTargetType) => Promise<boolean>;
  /** Stop active assistance session (keeps current space preview or stays on space) */
  stopAssistance: () => Promise<void>;
  /** Return immediately to the admin space and close any active assistance session */
  exitPreview: () => void;
}

const RolePreviewContext = createContext<RolePreviewContextValue>({
  realRole: undefined,
  canPreviewSpaces: false,
  previewRole: null,
  isPreviewActive: false,
  effectiveAdminRole: undefined,
  assistanceSession: null,
  isAssistanceLoading: false,
  switchPreviewSpace: () => {},
  startAssistance: async () => false,
  stopAssistance: async () => {},
  exitPreview: () => {},
});

export function RolePreviewProvider({ children }: { children: React.ReactNode }) {
  const { userProfile } = useUser();
  const router = useRouter();
  const pathname = usePathname();
  const [storedRole, setStoredRole] = useState<PreviewSpaceRole | null>(null);
  const [assistanceSession, setAssistanceSession] = useState<AssistanceSessionInfo | null>(null);
  const [isAssistanceLoading, setIsAssistanceLoading] = useState(false);

  const realRole = userProfile?.role;
  const canPreviewSpaces = realRole === 'admin';

  useEffect(() => {
    if (!canPreviewSpaces) {
      setStoredRole(null);
      setAssistanceSession(null);
      try {
        sessionStorage.removeItem(STORAGE_KEY);
      } catch {}
      return;
    }
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY) as PreviewSpaceRole | null;
      if (saved && ['admin', 'fournisseur', 'commercial', 'user'].includes(saved)) {
        setStoredRole(saved);
      }
      if (sessionStorage.getItem(ASSISTANCE_FLAG_KEY) !== '1') {
        return;
      }
    } catch {
      return;
    }

    getActiveAssistanceSessionAction()
      .then((active) => {
        if (active) {
          setAssistanceSession(active);
          const mapped: PreviewSpaceRole = active.targetType === 'client' ? 'user' : active.targetType;
          setStoredRole(mapped);
          try {
            sessionStorage.setItem(STORAGE_KEY, mapped);
          } catch {}
        } else {
          try {
            sessionStorage.removeItem(ASSISTANCE_FLAG_KEY);
          } catch {}
        }
      })
      .catch(() => {});
  }, [canPreviewSpaces]);

  const previewRole: PreviewSpaceRole | null = canPreviewSpaces ? storedRole : null;
  const isPreviewActive = Boolean(canPreviewSpaces && previewRole && previewRole !== 'admin');

  const effectiveAdminRole: 'admin' | 'fournisseur' | 'commercial' | undefined = (() => {
    if (!realRole) return undefined;
    if (canPreviewSpaces && assistanceSession) {
      if (
        assistanceSession.targetType === 'admin' ||
        assistanceSession.targetType === 'fournisseur' ||
        assistanceSession.targetType === 'commercial'
      ) {
        return assistanceSession.targetType;
      }
    }
    if (canPreviewSpaces && (previewRole === 'fournisseur' || previewRole === 'commercial')) {
      return previewRole;
    }
    if (realRole === 'admin' || realRole === 'fournisseur' || realRole === 'commercial') {
      return realRole;
    }
    return undefined;
  })();

  const stopAssistance = useCallback(async () => {
    if (!canPreviewSpaces) return;
    setIsAssistanceLoading(true);
    try {
      await stopAssistanceSessionAction();
      setAssistanceSession(null);
      try {
        sessionStorage.removeItem(ASSISTANCE_FLAG_KEY);
      } catch {}
      router.refresh();
    } finally {
      setIsAssistanceLoading(false);
    }
  }, [canPreviewSpaces, router]);

  const switchPreviewSpace = useCallback(
    (nextRole: PreviewSpaceRole) => {
      if (!canPreviewSpaces) return;
      const normalized: PreviewSpaceRole | null = nextRole === 'admin' ? null : nextRole;

      // If switching away from an active assistance session for another space, close it cleanly
      if (assistanceSession) {
        const currentMapped: PreviewSpaceRole =
          assistanceSession.targetType === 'client' ? 'user' : assistanceSession.targetType;
        if (currentMapped !== nextRole) {
          void stopAssistanceSessionAction().then(() => setAssistanceSession(null));
        }
      }

      setStoredRole(normalized);
      try {
        if (normalized) {
          sessionStorage.setItem(STORAGE_KEY, normalized);
        } else {
          sessionStorage.removeItem(STORAGE_KEY);
        }
      } catch {}

      if (nextRole === 'user') {
        try {
          document.cookie = 'pixia_admin_user_preview=1; path=/; max-age=14400; SameSite=Lax';
        } catch {}
        if (!pathname?.startsWith('/mon-compte')) {
          router.push('/mon-compte');
        } else {
          router.refresh();
        }
      } else {
        try {
          document.cookie = 'pixia_admin_user_preview=; path=/; max-age=0; SameSite=Lax';
        } catch {}
        if (!pathname?.startsWith('/admin')) {
          router.push('/admin');
        }
      }
    },
    [canPreviewSpaces, assistanceSession, pathname, router]
  );

  const startAssistance = useCallback(
    async (targetId: string, targetType: AssistanceTargetType): Promise<boolean> => {
      if (!canPreviewSpaces) return false;
      setIsAssistanceLoading(true);
      try {
        const res = await startAssistanceSessionAction({ targetId, targetType });
        if (!res.success || !res.session) return false;

        setAssistanceSession(res.session);
        const mappedRole: PreviewSpaceRole = targetType === 'client' ? 'user' : targetType;
        setStoredRole(mappedRole);
        try {
          sessionStorage.setItem(STORAGE_KEY, mappedRole);
          sessionStorage.setItem(ASSISTANCE_FLAG_KEY, '1');
        } catch {}

        if (targetType === 'client') {
          if (!pathname?.startsWith('/mon-compte')) {
            router.push('/mon-compte');
          } else {
            router.refresh();
          }
        } else {
          if (!pathname?.startsWith('/admin')) {
            router.push('/admin');
          } else {
            router.refresh();
          }
        }
        return true;
      } catch (err) {
        console.error('[RolePreviewContext] startAssistance failed:', err);
        return false;
      } finally {
        setIsAssistanceLoading(false);
      }
    },
    [canPreviewSpaces, pathname, router]
  );

  const exitPreview = useCallback(() => {
    setStoredRole(null);
    try {
      sessionStorage.removeItem(STORAGE_KEY);
      sessionStorage.removeItem(ASSISTANCE_FLAG_KEY);
      document.cookie = 'pixia_admin_user_preview=; path=/; max-age=0; SameSite=Lax';
    } catch {}
    if (assistanceSession) {
      setAssistanceSession(null);
      void stopAssistanceSessionAction().finally(() => {
        if (!pathname?.startsWith('/admin')) {
          router.push('/admin');
        } else {
          router.refresh();
        }
      });
      return;
    }
    if (!pathname?.startsWith('/admin')) {
      router.push('/admin');
    }
  }, [assistanceSession, pathname, router]);

  return (
    <RolePreviewContext.Provider
      value={{
        realRole,
        canPreviewSpaces,
        previewRole,
        isPreviewActive,
        effectiveAdminRole,
        assistanceSession,
        isAssistanceLoading,
        switchPreviewSpace,
        startAssistance,
        stopAssistance,
        exitPreview,
      }}
    >
      {children}
    </RolePreviewContext.Provider>
  );
}

export function useRolePreview() {
  return useContext(RolePreviewContext);
}
