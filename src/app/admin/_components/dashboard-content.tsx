'use client';

import { Dashboard } from './dashboard-new/Dashboard';
import { FournisseurDashboard } from './dashboard-new/FournisseurDashboard';
import { TransitaireDashboard } from './dashboard-new/TransitaireDashboard';
import { CommercialDashboard } from './dashboard-new/CommercialDashboard';
import { useTheme } from '@/contexts/ThemeProvider';
import { useUser } from '@/firebase';
import { useRolePreview } from '@/contexts/RolePreviewContext';
import { AssistanceAccountSelector } from '@/components/admin/RolePreviewSwitcher';
import { getAvatarUrl } from '@/lib/avatar';

export function DashboardContent() {
  const { isDark } = useTheme();
  const { userProfile } = useUser();
  const { canPreviewSpaces, effectiveAdminRole, assistanceSession } = useRolePreview();
  const currentTheme = isDark ? 'dark' : 'light';
  const activeRole = effectiveAdminRole || userProfile?.role;

  const roleName = activeRole === 'admin' ? 'Administrateur'
    : activeRole === 'fournisseur' ? 'Fournisseur'
    : activeRole === 'transitaire' ? 'Transitaire'
    : activeRole === 'commercial' ? 'Commercial'
    : 'Utilisateur';

  if (activeRole === 'transitaire') {
    return (
      <TransitaireDashboard
        userName={userProfile?.displayName}
        userAvatar={getAvatarUrl(userProfile?.photoURL, 'fournisseur', userProfile?.displayName || '')}
        isDark={isDark}
      />
    );
  }

  if (activeRole === 'fournisseur') {
    return (
      <>
        {canPreviewSpaces && (
          <AssistanceAccountSelector
            targetType="fournisseur"
            defaultExpanded={!assistanceSession || assistanceSession.targetType !== 'fournisseur'}
          />
        )}
        <FournisseurDashboard
          userName={assistanceSession?.targetType === 'fournisseur' ? assistanceSession.targetName : userProfile?.displayName}
          userAvatar={getAvatarUrl(userProfile?.photoURL, 'fournisseur', userProfile?.displayName || '')}
          isDark={isDark}
        />
      </>
    );
  }

  if (activeRole === 'commercial') {
    return (
      <>
        {canPreviewSpaces && (
          <AssistanceAccountSelector
            targetType="commercial"
            defaultExpanded={!assistanceSession || assistanceSession.targetType !== 'commercial'}
          />
        )}
        <CommercialDashboard
          userName={assistanceSession?.targetType === 'commercial' ? assistanceSession.targetName : userProfile?.displayName}
          userAvatar={getAvatarUrl(userProfile?.photoURL, 'commercial', userProfile?.displayName || '')}
          isDark={isDark}
        />
      </>
    );
  }

  return (
    <Dashboard 
      theme={currentTheme} 
      onOpenChat={() => {}} 
      userName={userProfile?.displayName}
      userAvatar={userProfile?.photoURL}
      userRole={roleName}
      rawRole={activeRole}
    />
  );
}
