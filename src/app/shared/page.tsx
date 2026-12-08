import { createServerSupabaseClient } from '@/lib/supabase/server';
import { listSharedFolders } from '@/services/files';
import type { SharedFolder } from '@/types';
import { ProtectedShell } from '@/components/ProtectedShell';
import { SharedFoldersClient } from './SharedFoldersClient';

export default async function SharedFoldersPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let initialFolders: SharedFolder[] = [];
  if (user) {
    initialFolders = await listSharedFolders(supabase, user.id).catch(() => [] as SharedFolder[]);
  }

  return (
    <ProtectedShell>
      <SharedFoldersClient initialFolders={initialFolders} />
    </ProtectedShell>
  );
}
