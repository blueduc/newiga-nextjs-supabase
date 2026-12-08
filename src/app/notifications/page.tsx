import { createServerSupabaseClient } from '@/lib/supabase/server';
import { listNotifications } from '@/services/social';
import type { AppNotification } from '@/types';
import { ProtectedShell } from '@/components/ProtectedShell';
import { NotificationsClient } from './NotificationsClient';

export default async function NotificationsPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let initialNotifications: AppNotification[] = [];
  if (user) {
    initialNotifications = await listNotifications(supabase, user.id).catch(
      () => [] as AppNotification[],
    );
  }

  return (
    <ProtectedShell>
      <NotificationsClient initialNotifications={initialNotifications} />
    </ProtectedShell>
  );
}
