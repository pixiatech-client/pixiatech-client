import { redirect } from 'next/navigation';
import { AuthError, requireSession } from '@/lib/auth-guards';
import { isTransitaireRole } from '@/lib/estimation-new/transitaire-service';
import { TransitaireDashboard } from '@/app/admin/_components/dashboard-new/TransitaireDashboard';

export const dynamic = 'force-dynamic';

export default async function AdminTransitairePage() {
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

  const allowed = user.role === 'admin' || (await isTransitaireRole(user.role));
  if (!allowed) {
    redirect('/admin');
  }

  return (
    <TransitaireDashboard
      userName={user.displayName}
      userAvatar={user.photoURL}
    />
  );
}
