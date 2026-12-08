import { createServerSupabaseClient } from '@/lib/supabase/server';
import { listFiles } from '@/services/files';
import type { FileRecord } from '@/types';
import { ProtectedShell } from '@/components/ProtectedShell';
import { AskClient } from './AskClient';

export default async function AskPage() {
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
      <AskClient initialFiles={initialFiles} />
    </ProtectedShell>
  );
}
