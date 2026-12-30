import type { ClientTab } from './_client/ClientPortal';
import { EstimationNewClientPortal } from './_client/EstimationNewClientPortal';

export default async function MonComptePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; dispute?: string }>;
}) {
  const { tab, dispute } = await searchParams;
  const initialTab = (tab as ClientTab | undefined) || 'dashboard';

  return <EstimationNewClientPortal initialTab={initialTab} initialDisputeId={dispute} />;
}
