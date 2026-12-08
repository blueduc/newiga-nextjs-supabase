import type { SupabaseClient } from '@supabase/supabase-js';
import { ACCEPTED_MIME_TYPES, inferMimeType, STORAGE_BUCKET, validateUploadType } from '@/lib/constants';
import { withTimeoutRetry } from '@/lib/async';
import type { FileRecord, FileScope, SharedFolder } from '@/types';
import { enqueueFileForProcessingIfEnabled, processPendingFiles } from './indexing';

interface FileSummaryRow {
  file_id: string;
  summary: string | null;
  chunk_index: number;
}

function emitWindowEvent(name: string, detail?: Record<string, unknown>) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

function safeSegment(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9-_\u4e00-\u9fa5]+/g, '-').replace(/^-|-$/g, '') || 'folder';
}

export function privatePath(userId: string, fileName: string) {
  return `${userId}/private/${Date.now()}-${fileName}`;
}

export function sharedPath(userId: string, folderSlug: string, fileName: string) {
  return `${userId}/shared/${safeSegment(folderSlug)}/${Date.now()}-${fileName}`;
}

async function attachFileSummaries(client: SupabaseClient, files: FileRecord[]) {
  if (files.length === 0) return files;
  const fileIds = files.map((file) => file.id);
  try {
    const { data, error } = await withTimeoutRetry(
      () =>
        client
          .from('document_chunks')
          .select('file_id, summary, chunk_index')
          .in('file_id', fileIds)
          .not('summary', 'is', null)
          .order('chunk_index', { ascending: true }),
      3000,
      '加载文件摘要超时',
      0,
    );
    if (error) throw error;
    const summaryMap = new Map<string, string>();
    for (const row of (data || []) as FileSummaryRow[]) {
      if (!row.summary || summaryMap.has(row.file_id)) continue;
      summaryMap.set(row.file_id, row.summary);
    }
    return files.map((file) => ({
      ...file,
      summary: summaryMap.get(file.id) || file.summary || null,
    }));
  } catch (error) {
    console.warn('加载文件摘要失败，不影响列表展示', error);
    return files;
  }
}

export async function listFiles(client: SupabaseClient, userId: string, scope: FileScope, sharedFolderId?: string) {
  let query = client.from('files').select('*, shared_folder:shared_folders(*)').eq('owner_id', userId).eq('scope', scope).order('updated_at', { ascending: false });
  if (sharedFolderId) query = query.eq('shared_folder_id', sharedFolderId);
  const { data, error } = await query;
  if (error) throw error;
  return attachFileSummaries(client, (data || []) as FileRecord[]);
}

export async function listAccessibleFiles(client: SupabaseClient, scope?: FileScope) {
  let query = client.from('files').select('*, shared_folder:shared_folders(*)').order('updated_at', { ascending: false }).limit(30);
  if (scope) query = query.eq('scope', scope);
  const { data, error } = await query;
  if (error) throw error;
  return attachFileSummaries(client, (data || []) as FileRecord[]);
}

export async function getFolderFiles(client: SupabaseClient, folderId: string) {
  const { data, error } = await client.from('files').select('*').eq('shared_folder_id', folderId).order('updated_at', { ascending: false });
  if (error) throw error;
  return attachFileSummaries(client, (data || []) as FileRecord[]);
}

export async function createSharedFolder(client: SupabaseClient, userId: string, title: string, description?: string) {
  const slug = safeSegment(title);
  const { data, error } = await client
    .from('shared_folders')
    .insert({ owner_id: userId, bucket: STORAGE_BUCKET, path: `${userId}/shared/${slug}`, title, description: description || null })
    .select('*')
    .single();
  if (error) throw error;
  emitWindowEvent('filebox-folders-changed', { ownerId: userId });
  return data as SharedFolder;
}

export async function listSharedFolders(client: SupabaseClient, ownerId: string) {
  const { data, error } = await client.from('shared_folders').select('*, owner:profiles(*)').eq('owner_id', ownerId).order('updated_at', { ascending: false });
  if (error) throw error;
  return (data || []) as SharedFolder[];
}

export async function getSharedFolder(client: SupabaseClient, folderId: string) {
  const { data, error } = await client.from('shared_folders').select('*, owner:profiles(*)').eq('id', folderId).maybeSingle();
  if (error) throw error;
  return data as SharedFolder | null;
}

async function notifyFollowers(client: SupabaseClient, ownerId: string, type: string, sharedFolderId: string | null, filePath: string | null) {
  const { data: follows, error } = await client.from('follows').select('follower_id').eq('following_id', ownerId);
  if (error) throw error;
  const rows = (follows || []).map((follow) => ({ user_id: follow.follower_id, actor_id: ownerId, type, shared_folder_id: sharedFolderId, file_path: filePath }));
  if (rows.length === 0) return;
  const { error: insertError } = await client.from('notifications').insert(rows);
  if (insertError) throw insertError;
}

export async function uploadManagedFile(client: SupabaseClient, options: { userId: string; file: File; scope: FileScope; sharedFolder?: SharedFolder }) {
  const { userId, file, scope, sharedFolder } = options;
  if (!validateUploadType(file)) throw new Error('仅支持文本和图片文件');
  if (scope === 'shared' && !sharedFolder) throw new Error('共享文件必须属于共享目录');

  const path = scope === 'private' ? privatePath(userId, file.name) : sharedPath(userId, sharedFolder!.title, file.name);
  const inferredMimeType = inferMimeType(file.name);
  const contentType = ACCEPTED_MIME_TYPES.includes(file.type) ? file.type : inferredMimeType;
  const uploadFile = contentType && file.type !== contentType
    ? new File([file], file.name, { type: contentType, lastModified: file.lastModified })
    : file;
  const { error: uploadError } = await client.storage.from(STORAGE_BUCKET).upload(path, uploadFile, { upsert: false, contentType });
  if (uploadError) throw uploadError;

  const { data, error } = await client.from('files').insert({
    owner_id: userId,
    bucket: STORAGE_BUCKET,
    path,
    name: file.name,
    size: file.size,
    mime_type: contentType || null,
    scope,
    shared_folder_id: sharedFolder?.id || null,
  }).select('*').single();

  if (error) {
    await client.storage.from(STORAGE_BUCKET).remove([path]);
    throw error;
  }

  if (scope === 'shared') await notifyFollowers(client, userId, 'file_created', sharedFolder!.id, path);
  const fileRecord = data as FileRecord;
  emitWindowEvent('filebox-files-changed', { ownerId: userId, scope, folderId: sharedFolder?.id || null });
  enqueueFileForProcessingIfEnabled(client, userId, fileRecord.id)
    .then((enqueued) => {
      if (!enqueued) return;
      return processPendingFiles(client, 5).catch((processError) => {
        console.warn('标签处理触发失败，可稍后在设置页手动触发处理', processError);
      });
    })
    .catch((processingError) => {
      console.warn('标签处理入队失败，不影响文件上传', processingError);
    });
  return fileRecord;
}

export async function deleteManagedFile(client: SupabaseClient, file: FileRecord) {
  const { data, error } = await client.functions.invoke('processing-worker', {
    body: { action: 'delete-file', fileId: file.id },
  });
  if (error) throw error;
  const payload = (data || {}) as { ok?: boolean; error?: string; cleanup_error?: string | null };
  if (!payload.ok) throw new Error(payload.error || '删除文件失败');
  if (payload.cleanup_error) {
    console.warn('文件记录已删除，但 Storage 清理失败，需稍后重试清理', payload.cleanup_error);
  }
  if (file.scope === 'shared') await notifyFollowers(client, file.owner_id, 'file_deleted', file.shared_folder_id, file.path);
  emitWindowEvent('filebox-files-changed', { ownerId: file.owner_id, scope: file.scope, folderId: file.shared_folder_id || null });
}

export async function createSignedUrl(client: SupabaseClient, file: FileRecord, expiresIn = 900) {
  const { data, error } = await client.storage.from(file.bucket).createSignedUrl(file.path, expiresIn);
  if (error) throw error;
  return data.signedUrl;
}

export async function downloadFile(client: SupabaseClient, file: Pick<FileRecord, 'bucket' | 'path' | 'name'>) {
  const { data, error } = await client.storage.from(file.bucket).download(file.path);
  if (error) throw error;
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function readTextFile(client: SupabaseClient, file: FileRecord) {
  const { data, error } = await client.storage.from(file.bucket).download(file.path);
  if (error) throw error;
  return data.text();
}
