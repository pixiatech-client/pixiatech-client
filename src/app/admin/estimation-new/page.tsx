import { redirect } from 'next/navigation';
import { AuthError, requireAdminFresh } from '@/lib/auth-guards';
import {
  ESTIMATION_NEW_LABEL,
  ESTIMATION_NEW_ROLLOUT_ENABLED,
} from '@/lib/estimation-new/config';

export const dynamic = 'force-dynamic';

export default async function AdminEstimationNewPage() {
  let adminUser;
  try {
    adminUser = await requireAdminFresh();
  } catch (error) {
    if (error instanceof AuthError && error.status === 401) {
      redirect('/admin/login');
    }
    redirect('/admin');
  }

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto space-y-6">
      <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-6 space-y-3">
        <div className="inline-flex items-center gap-2 rounded-full bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-600 dark:text-amber-400">
          Accès administrateur uniquement
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {ESTIMATION_NEW_LABEL}
        </h1>
        <p className="text-sm text-muted-foreground">
          Point d&apos;entrée du nouveau module Estimation. Cette route est protégée côté serveur
          pour le rôle administrateur ({adminUser.email}).
        </p>
        <div className="pt-2 text-xs text-muted-foreground">
          Statut du déploiement global :{' '}
          <span className="font-semibold text-foreground">
            {ESTIMATION_NEW_ROLLOUT_ENABLED ? 'Activé' : 'Désactivé (mode administrateur uniquement)'}
          </span>
        </div>
      </div>
    </div>
  );
}
