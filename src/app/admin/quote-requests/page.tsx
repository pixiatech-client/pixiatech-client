'use client';

import { EstimationDashboard } from './_components/estimation/pages/EstimationDashboard';
import { useUser } from '@/firebase';
import { useRolePreview } from '@/contexts/RolePreviewContext';

export default function AdminQuoteRequestsPage() {
  const { userProfile } = useUser();
  const { effectiveAdminRole, assistanceSession } = useRolePreview();
  const userRole = effectiveAdminRole || userProfile?.role || 'commercial';
  const effectiveUserId =
    assistanceSession && (assistanceSession.targetType === 'fournisseur' || assistanceSession.targetType === 'commercial')
      ? assistanceSession.targetId
      : userProfile?.uid;
  const effectiveUserName =
    assistanceSession && (assistanceSession.targetType === 'fournisseur' || assistanceSession.targetType === 'commercial')
      ? assistanceSession.targetName
      : userProfile?.displayName;

  return <EstimationDashboard userRole={userRole} userId={effectiveUserId} userName={effectiveUserName} />;
}
