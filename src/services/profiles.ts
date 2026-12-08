import type { SupabaseClient } from '@supabase/supabase-js';
import type { Profile } from '@/types';

export async function getProfile(client: SupabaseClient, userId: string) {
  const { data, error } = await client.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (error) throw error;
  return data as Profile | null;
}

export async function upsertProfile(client: SupabaseClient, profile: Pick<Profile, 'id' | 'username'> & Partial<Profile>) {
  const { data, error } = await client.from('profiles').upsert(profile).select('*').single();
  if (error) throw error;
  return data as Profile;
}

export async function searchProfiles(client: SupabaseClient, keyword: string) {
  if (!keyword.trim()) return [];
  const { data, error } = await client
    .from('profiles')
    .select('*')
    .ilike('username', `%${keyword.trim()}%`)
    .limit(8);
  if (error) throw error;
  return (data || []) as Profile[];
}

export async function getProfileByUsername(client: SupabaseClient, username: string) {
  const { data, error } = await client.from('profiles').select('*').eq('username', username).maybeSingle();
  if (error) throw error;
  return data as Profile | null;
}
