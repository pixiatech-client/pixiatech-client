'use client';

import { PERMISSION_ROWS, type PermissionKey, type PermissionMatrix } from '@/lib/estimation-new/types';

interface PermissionMatrixProps {
  value: PermissionMatrix;
  onChange: (next: PermissionMatrix) => void;
  disabled?: boolean;
  idPrefix?: string;
}

export function PermissionMatrixTable({
  value,
  onChange,
  disabled = false,
  idPrefix = 'perm',
}: PermissionMatrixProps) {
  const toggleCell = (targetRole: 'fournisseur' | 'transitaire', key: PermissionKey) => {
    if (disabled) return;
    onChange({
      fournisseur:
        targetRole === 'fournisseur'
          ? { ...value.fournisseur, [key]: !value.fournisseur[key] }
          : { ...value.fournisseur },
      transitaire:
        targetRole === 'transitaire'
          ? { ...value.transitaire, [key]: !value.transitaire[key] }
          : { ...value.transitaire },
    });
  };

  return (
    <div className="overflow-x-auto rounded-md border border-[#E2E6EC] bg-white">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-[#E2E6EC] bg-[#F8FAFC] text-left text-xs font-semibold text-[#475569]">
            <th className="px-4 py-2.5">Donnée partagée</th>
            <th className="w-36 px-4 py-2.5 text-center">Fournisseur</th>
            <th className="w-36 px-4 py-2.5 text-center">Transitaire</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#EEF1F5]">
          {PERMISSION_ROWS.map((row) => (
            <tr key={row.key} className="hover:bg-[#F8FAFC]">
              <td className="px-4 py-2.5">
                <div className="font-medium text-[#0F172A]">{row.label}</div>
                <div className="text-xs text-[#64748B]">{row.description}</div>
              </td>
              <td className="px-4 py-2.5 text-center">
                <SwitchControl
                  checked={value.fournisseur[row.key]}
                  disabled={disabled}
                  label={`${row.label} visible pour le fournisseur`}
                  testId={`${idPrefix}-fournisseur-${row.key}`}
                  onToggle={() => toggleCell('fournisseur', row.key)}
                />
              </td>
              <td className="px-4 py-2.5 text-center">
                <SwitchControl
                  checked={value.transitaire[row.key]}
                  disabled={disabled}
                  label={`${row.label} visible pour le transitaire`}
                  testId={`${idPrefix}-transitaire-${row.key}`}
                  onToggle={() => toggleCell('transitaire', row.key)}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface SwitchControlProps {
  checked: boolean;
  disabled?: boolean;
  label: string;
  testId?: string;
  onToggle: () => void;
}

function SwitchControl({ checked, disabled, label, testId, onToggle }: SwitchControlProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      data-testid={testId}
      disabled={disabled}
      onClick={onToggle}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-1 ${
        disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
      } ${checked ? 'bg-[#1D4ED8]' : 'bg-[#CBD5E1]'}`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
          checked ? 'translate-x-[19px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  );
}
