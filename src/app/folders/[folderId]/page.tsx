import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getFolderFiles, getSharedFolder } from '@/services/files';
import type { FileRecord, SharedFolder } from '@/types';
import { ProtectedShell } from '@/components/ProtectedShell';
import { FolderDetailClient } from './FolderDetailClient';

export default async function FolderDetailPage({
  params,
}: {
  params: Promise<{ folderId: string }>;
}) {
  const { folderId } = await params;
  const supabase = await createServerSupabaseClient();

  let initialFolder: SharedFolder | null = null;
  let initialFiles: FileRecord[] = [];
  [initialFolder, initialFiles] = await Promise.all([
    getSharedFolder(supabase, folderId).catch(() => null),
    getFolderFiles(supabase, folderId).catch(() => [] as FileRecord[]),
  ]);

  return (
    <ProtectedShell>
      <FolderDetailClient
        folderId={folderId}
        initialFolder={initialFolder}
        initialFiles={initialFiles}
      />
    </ProtectedShell>
  );
}
