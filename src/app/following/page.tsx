import { createServerSupabaseClient } from '@/lib/supabase/server';
import { listFollowing, listNotifications } from '@/services/social';
import type { AppNotification, Profile } from '@/types';
import { ProtectedShell } from '@/components/ProtectedShell';
import { FollowingClient } from './FollowingClient';

export default async function FollowingPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let initialFollowing: Profile[] = [];
  let initialNotifications: AppNotification[] = [];
  if (user) {
    [initialFollowing, initialNotifications] = await Promise.all([
      listFollowing(supabase, user.id).catch(() => [] as Profile[]),
      listNotifications(supabase, user.id).catch(() => [] as AppNotification[]),
    ]);
  }

  return (
    <ProtectedShell>
      <FollowingClient
        initialFollowing={initialFollowing}
        initialNotifications={initialNotifications}
      />
    </ProtectedShell>
  );
}
