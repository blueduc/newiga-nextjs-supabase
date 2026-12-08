export type FileScope = 'private' | 'shared';
export type NotificationType = 'file_created' | 'file_updated' | 'file_deleted' | 'folder_updated';

export interface Profile {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  created_at: string;
}

export interface SharedFolder {
  id: string;
  owner_id: string;
  bucket: string;
  path: string;
  title: string;
  description: string | null;
  created_at: string;
  updated_at: string;
  owner?: Profile;
}

export interface FileRecord {
  id: string;
  owner_id: string;
  bucket: string;
  path: string;
  name: string;
  size: number | null;
  mime_type: string | null;
  scope: FileScope;
  shared_folder_id: string | null;
  created_at: string;
  updated_at: string;
  processing_status?: 'pending' | 'queued' | 'processing' | 'ready' | 'failed' | 'skipped';
  processing_updated_at?: string | null;
  processing_error?: string | null;
  summary?: string | null;
  shared_folder?: SharedFolder;
}

export interface AppNotification {
  id: string;
  user_id: string;
  actor_id: string;
  type: NotificationType;
  shared_folder_id: string | null;
  file_path: string | null;
  read_at: string | null;
  created_at: string;
  actor?: Profile;
  shared_folder?: SharedFolder;
}

export interface AiCitation {
  id: string;
  name: string;
  path: string;
  type: 'text' | 'image';
  bucket?: string;
  refs?: number[];
}

export interface ProcessingSettings {
  user_id: string;
  auto_enqueue_enabled: boolean;
  created_at: string;
  updated_at: string;
}
