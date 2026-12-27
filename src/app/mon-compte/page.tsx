import { ClientPortal } from './_client/ClientPortal';
import type { ClientTab } from './_client/ClientPortal';
import { EstimationNewClientPortal } from './_client/EstimationNewClientPortal';
import { ESTIMATION_NEW_ROLLOUT_ENABLED } from '@/lib/estimation-new/config';
import { getCurrentAdminUser } from '@/app/admin/actions';

export default async function MonComptePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; dispute?: string; newPortal?: string }>;
}) {
  const { tab, dispute, newPortal } = await searchParams;
  const initialTab = (tab as ClientTab | undefined) || 'dashboard';

  // Tant que l'interrupteur global est désactivé, l'ancien espace client reste intact pour les clients.
  // Seul l'administrateur peut prévisualiser le nouveau portail via ?newPortal=1.
  if (ESTIMATION_NEW_ROLLOUT_ENABLED) {
    return <EstimationNewClientPortal initialTab={initialTab} initialDisputeId={dispute} />;
  }

  if (newPortal === '1') {
    const admin = await getCurrentAdminUser().catch(() => null);
    if (admin && !('error' in admin) && admin.role === 'admin') {
      return <EstimationNewClientPortal initialTab={initialTab} initialDisputeId={dispute} />;
    }
  }

  return <ClientPortal initialTab={initialTab} initialDisputeId={dispute} />;
}
