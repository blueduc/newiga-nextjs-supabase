import type { SupabaseClient } from '@supabase/supabase-js';
import type { ProcessingSettings } from '@/types';

export async function enqueueFileForProcessing(client: SupabaseClient, fileId: string, force = false) {
  const { error } = await client.functions.invoke('processing-worker', {
    body: { action: 'enqueue-file', fileId, force },
  });
  if (error) throw error;
}

export async function enqueueFileForProcessingIfEnabled(client: SupabaseClient, userId: string, fileId: string) {
  const settings = await getProcessingSettings(client, userId);
  if (settings && !settings.auto_enqueue_enabled) return false;
  await enqueueFileForProcessing(client, fileId);
  return true;
}

export async function processPendingFiles(client: SupabaseClient, limit = 5) {
  const { data, error } = await client.functions.invoke('processing-worker', {
    body: { action: 'process', limit },
  });
  if (error) throw error;
  return data as {
    ok: boolean;
    accepted: boolean;
    background?: boolean;
    processed?: number;
    reason?: string;
  };
}

export async function getProcessingSettings(client: SupabaseClient, userId: string) {
  const { data, error } = await client.from('processing_settings').select('*').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return data as ProcessingSettings | null;
}

export async function saveProcessingSettings(client: SupabaseClient, settings: Partial<ProcessingSettings> & { user_id: string }) {
  const payload: Partial<ProcessingSettings> & { user_id: string; updated_at: string } = {
    ...settings,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await client
    .from('processing_settings')
    .upsert(payload)
    .select('*')
    .single();
  if (error) throw error;
  return data as ProcessingSettings;
}
