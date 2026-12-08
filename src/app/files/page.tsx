import { createServerSupabaseClient } from '@/lib/supabase/server';
import { listFiles } from '@/services/files';
import type { FileRecord } from '@/types';
import { ProtectedShell } from '@/components/ProtectedShell';
import { MyFilesClient } from './MyFilesClient';

export default async function MyFilesPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let initialFiles: FileRecord[] = [];
  if (user) {
    initialFiles = await listFiles(supabase, user.id, 'private').catch(() => [] as FileRecord[]);
  }

  return (
    <ProtectedShell>
      <MyFilesClient initialFiles={initialFiles} />
    </ProtectedShell>
  );
}
