import { createServerSupabaseClient } from '@/lib/supabase/server';
import { listFiles, listSharedFolders } from '@/services/files';
import { listNotifications } from '@/services/social';
import type { AppNotification, FileRecord } from '@/types';
import { ProtectedShell } from '@/components/ProtectedShell';
import { DashboardClient } from './DashboardClient';

export default async function DashboardPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let initialFiles: FileRecord[] = [];
  let initialFolders = 0;
  let initialNotifications: AppNotification[] = [];

  if (user) {
    const [files, folders, notifications] = await Promise.all([
      listFiles(supabase, user.id, 'private').catch(() => [] as FileRecord[]),
      listSharedFolders(supabase, user.id).catch(() => []),
      listNotifications(supabase, user.id).catch(() => [] as AppNotification[]),
    ]);
    initialFiles = files;
    initialFolders = folders.length;
    initialNotifications = notifications;
  }

  return (
    <ProtectedShell>
      <DashboardClient
        initialFiles={initialFiles}
        initialFolders={initialFolders}
        initialNotifications={initialNotifications}
      />
    </ProtectedShell>
  );
}
