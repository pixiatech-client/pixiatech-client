import { cookies } from 'next/headers';
import { decrypt } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { getActiveAssistanceSession } from '@/lib/assistance-session';
import { getCurrentAdminUser } from '@/app/admin/actions';

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get('client_session')?.value;

  if (sessionCookie) {
    try {
      const payload = await decrypt(sessionCookie);
      if (payload.customerId) {
        return <>{children}</>;
      }
    } catch {
      // fall through to admin assistance/preview check
    }
  }

  // Allow verified admin in Assistance Mode or User Preview Mode
  const assistance = await getActiveAssistanceSession();
  if (assistance && assistance.targetType === 'client') {
    return <>{children}</>;
  }

  const previewCookie = cookieStore.get('pixia_admin_user_preview')?.value;
  if (previewCookie === '1') {
    const admin = await getCurrentAdminUser();
    if (admin && !('error' in admin) && admin.role === 'admin') {
      return <>{children}</>;
    }
  }

  redirect('/mon-compte/connexion');
}
