import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getProfileByUsername } from '@/services/profiles';
import { isFollowing } from '@/services/social';
import { listSharedFolders } from '@/services/files';
import type { Profile, SharedFolder } from '@/types';
import { ProtectedShell } from '@/components/ProtectedShell';
import { UserProfileClient } from './UserProfileClient';

export default async function UserProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let initialProfile: Profile | null = null;
  let initialFollowing = false;
  let initialFolders: SharedFolder[] = [];
  initialProfile = await getProfileByUsername(supabase, username).catch(() => null);
  if (initialProfile) {
    if (user) {
      initialFollowing = await isFollowing(supabase, user.id, initialProfile.id).catch(() => false);
    }
    initialFolders = await listSharedFolders(supabase, initialProfile.id).catch(
      () => [] as SharedFolder[],
    );
  }

  return (
    <ProtectedShell>
      <UserProfileClient
        username={username}
        initialProfile={initialProfile}
        initialFollowing={initialFollowing}
        initialFolders={initialFolders}
      />
    </ProtectedShell>
  );
}
