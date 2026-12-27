'use client';

import { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import type { GeneralSettings, PermissionMatrix } from '@/lib/estimation-new/types';
import { clonePermissionMatrix } from '@/lib/estimation-new/utils/orderRules';
import { PermissionMatrixTable } from './PermissionMatrix';

interface SettingsModalProps {
  open: boolean;
  globalPermissions: PermissionMatrix;
  generalSettings: GeneralSettings | null;
  onClose: () => void;
  onSavePermissions: (next: PermissionMatrix) => Promise<void>;
  onSaveGeneral: (payload: Pick<GeneralSettings, 'companyName' | 'warehouseLabel' | 'defaultTvaRate'>) => Promise<void>;
}

type SettingsTab = 'permissions' | 'general' | 'delais';

export function SettingsModal({
  open,
  globalPermissions,
  generalSettings,
  onClose,
  onSavePermissions,
  onSaveGeneral,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>('permissions');
  const [draftPerms, setDraftPerms] = useState<PermissionMatrix>(() =>
    clonePermissionMatrix(globalPermissions),
  );
  const [companyName, setCompanyName] = useState('');
  const [warehouseLabel, setWarehouseLabel] = useState('');
  const [defaultTvaRate, setDefaultTvaRate] = useState(20);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDraftPerms(clonePermissionMatrix(globalPermissions));
    if (generalSettings) {
      setCompanyName(generalSettings.companyName);
      setWarehouseLabel(generalSettings.warehouseLabel);
      setDefaultTvaRate(generalSettings.defaultTvaRate);
    }
    setSavedMsg(null);
    setError(null);
  }, [open, globalPermissions, generalSettings]);

  if (!open) return null;

  const handleSave = async () => {
    setSaving(true);
    setSavedMsg(null);
    setError(null);
    try {
      if (tab === 'permissions') {
        await onSavePermissions(draftPerms);
        setSavedMsg('Permissions globales enregistrées sur le serveur.');
      } else if (tab === 'general') {
        await onSaveGeneral({ companyName, warehouseLabel, defaultTvaRate });
        setSavedMsg('Paramètres généraux enregistrés.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[#E2E6EC] bg-white">
        <div className="flex items-center justify-between border-b border-[#E2E6EC] px-6 py-4">
          <div>
            <h2 id="settings-modal-title" className="font-display text-base font-bold text-[#0F172A]">
              Paramètres
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Configuration globale persistée côté serveur.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer les paramètres"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#64748B] hover:bg-[#F1F5F9] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-6 border-b border-[#E2E6EC] bg-[#F8FAFC] px-6 text-xs font-semibold">
          {(
            [
              { id: 'permissions', label: 'Permissions' },
              { id: 'general', label: 'Général' },
              { id: 'delais', label: 'Délais' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setSavedMsg(null);
                setError(null);
              }}
              className={`relative py-3 whitespace-nowrap cursor-pointer transition-colors ${
                tab === item.id ? 'text-[#1D4ED8]' : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              {item.label}
              {tab === item.id && (
                <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[#1D4ED8]" aria-hidden="true" />
              )}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {error && (
            <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B]">
              {error}
            </div>
          )}
          {savedMsg && (
            <div className="flex items-center gap-2 rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-3.5 py-2.5 text-xs font-medium text-[#166534]">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {savedMsg}
            </div>
          )}

          {tab === 'permissions' && (
            <div className="space-y-3">
              <p className="text-xs text-[#475569]">
                Ces réglages s’appliquent à toutes les commandes (sauf exception individuelle). Les permissions sont vérifiées côté serveur sur chaque requête.
              </p>
              <PermissionMatrixTable
                value={draftPerms}
                onChange={(next) => {
                  setDraftPerms(next);
                  setSavedMsg(null);
                }}
                idPrefix="global-perm"
              />
            </div>
          )}

          {tab === 'general' && (
            <div className="space-y-4 max-w-lg">
              <div>
                <label htmlFor="cfg-company" className="block text-xs font-semibold text-[#0F172A]">
                  Raison sociale
                </label>
                <input
                  id="cfg-company"
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-[#D4DAE3] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20"
                />
              </div>
              <div>
                <label htmlFor="cfg-warehouse" className="block text-xs font-semibold text-[#0F172A]">
                  Libellé entrepôt principal
                </label>
                <input
                  id="cfg-warehouse"
                  type="text"
                  value={warehouseLabel}
                  onChange={(e) => setWarehouseLabel(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-[#D4DAE3] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20"
                />
              </div>
              <div>
                <label htmlFor="cfg-tva" className="block text-xs font-semibold text-[#0F172A]">
                  Taux de TVA par défaut (%)
                </label>
                <input
                  id="cfg-tva"
                  type="number"
                  min={0}
                  max={30}
                  step={0.5}
                  value={defaultTvaRate}
                  onChange={(e) => setDefaultTvaRate(Number(e.target.value))}
                  className="mt-1.5 w-32 rounded-md border border-[#D4DAE3] px-3 py-2 font-mono text-sm text-[#0F172A] tabular-nums focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20"
                />
              </div>
            </div>
          )}

          {tab === 'delais' && generalSettings && (
            <div className="space-y-3">
              <p className="text-xs text-[#64748B]">
                Section hors périmètre conservée telle quelle (tri, doublon des 3 jours et marge de sécurité non modifiés).
              </p>
              <div className="overflow-hidden rounded-md border border-[#E2E6EC]">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E6EC] bg-[#F8FAFC] text-left text-xs font-semibold text-[#475569]">
                      <th className="px-4 py-2.5">Étape</th>
                      <th className="px-4 py-2.5 text-right">Délai</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF1F5]">
                    {generalSettings.delaySettings.items.map((item) => (
                      <tr key={item.id}>
                        <td className="px-4 py-2.5 text-[#0F172A]">{item.label}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs text-[#475569] tabular-nums">
                          {item.days} jours
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-[#F8FAFC]">
                      <td className="px-4 py-2.5 font-medium text-[#0F172A]">Marge de sécurité</td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold text-[#0F172A] tabular-nums">
                        {generalSettings.delaySettings.safetyMarginDays} jours
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#E2E6EC] bg-[#F8FAFC] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[#D4DAE3] bg-white px-3.5 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
          >
            Fermer
          </button>
          {tab !== 'delais' && (
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              data-testid="save-settings-btn"
              className="rounded-md bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF] cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Enregistrement...' : 'Enregistrer les réglages'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
