'use client';

import { Settings } from 'lucide-react';
import { TOP_MENU_ROLES, type Role } from '@/lib/estimation-new/types';

interface TopBarProps {
  activeRole: Role;
  onSelectRole: (role: Exclude<Role, 'entrepot'>) => void;
  onOpenSettings: () => void;
}

export function TopBar({ activeRole, onSelectRole, onOpenSettings }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#E2E6EC] bg-white">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-8 px-6">
        <span className="font-display text-lg font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0">
          FluxCommande
        </span>

        <nav
          aria-label="Rôles"
          className="flex items-center gap-6 overflow-x-auto text-sm font-medium"
        >
          {TOP_MENU_ROLES.map((item) => {
            const isActive = activeRole === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectRole(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative h-14 px-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2 ${
                  isActive
                    ? 'text-[#1D4ED8] font-semibold'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-[#1D4ED8]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center justify-end shrink-0 min-w-[132px]">
          {activeRole === 'administrateur' ? (
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-2 rounded-md border border-[#D4DAE3] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
            >
              <Settings className="h-3.5 w-3.5 text-[#475569]" aria-hidden="true" />
              Paramètres
            </button>
          ) : (
            <span className="text-xs font-medium text-[#64748B] whitespace-nowrap shrink-0">
              {TOP_MENU_ROLES.find((r) => r.id === activeRole)?.label}
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
