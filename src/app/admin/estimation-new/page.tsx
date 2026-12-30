import { redirect } from 'next/navigation';
import { AuthError, requireSession } from '@/lib/auth-guards';
import { ESTIMATION_NEW_ROLLOUT_ENABLED } from '@/lib/estimation-new/config';
import { isTransitaireRole } from '@/lib/estimation-new/transitaire-service';
import { loadDashboardOrders } from '@/lib/estimation-new/server/orders-loader';
import { EstimationDashboard } from '@/components/estimation-new/EstimationDashboard';
import type { Estimation, UserRole } from '@/lib/estimation-new/types/estimation';

export const dynamic = 'force-dynamic';

export default async function AdminEstimationNewPage() {
  let user;
  try {
    user = await requireSession();
  } catch (error) {
    if (error instanceof AuthError && error.status === 401) {
      redirect('/admin/login');
    }
    redirect('/admin');
  }

  if (user.status !== 'approved') {
    redirect('/admin');
  }

  const isAdmin = user.role === 'admin';
  const isTransitaire = await isTransitaireRole(user.role);
  const isCommercial = user.role === 'commercial';
  const isFournisseur = user.role === 'fournisseur';

  // Tant que l'interrupteur global est désactivé, seul l'administrateur accède à /admin/estimation-new
  if (!ESTIMATION_NEW_ROLLOUT_ENABLED && !isAdmin) {
    redirect('/admin');
  }

  if (!isAdmin && !isCommercial && !isFournisseur && !isTransitaire) {
    redirect('/admin');
  }

  const initialRole: UserRole = isAdmin
    ? 'admin'
    : isFournisseur
      ? 'fournisseur'
      : isTransitaire
        ? 'transitaire'
        : 'commercial';

  const loaderRole: 'admin' | 'commercial' | 'fournisseur' | 'transitaire' = isAdmin
    ? 'admin'
    : isFournisseur
      ? 'fournisseur'
      : isTransitaire
        ? 'transitaire'
        : 'commercial';

  const initialOrders = (await loadDashboardOrders(user, loaderRole).catch(
    () => []
  )) as Estimation[];

  return (
    <EstimationDashboard
      initialRole={initialRole}
      initialUserId={user.uid}
      initialUserName={user.displayName}
      initialOrders={initialOrders}
    />
  );
}
