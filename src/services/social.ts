import type { SupabaseClient } from '@supabase/supabase-js';
import type { AppNotification, Profile } from '@/types';

interface FollowingRow {
  profile: Profile | Profile[] | null;
}

export function isAbortLikeError(error: unknown) {
  if (!error) return false;
  if (error instanceof DOMException && error.name === 'AbortError') return true;
  const message = error instanceof Error ? error.message : String(error);
  return message.includes('AbortError')
    || message.includes('ERR_ABORTED')
    || message.includes('aborted')
    || message.includes('Abort fetching');
}

export async function followUser(client: SupabaseClient, followerId: string, followingId: string) {
  const { error } = await client.from('follows').insert({ follower_id: followerId, following_id: followingId });
  if (error) throw error;
}

export async function unfollowUser(client: SupabaseClient, followerId: string, followingId: string) {
  const { error } = await client.from('follows').delete().eq('follower_id', followerId).eq('following_id', followingId);
  if (error) throw error;
}

export async function isFollowing(client: SupabaseClient, followerId: string, followingId: string) {
  const { data, error } = await client.from('follows').select('follower_id').eq('follower_id', followerId).eq('following_id', followingId).maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

export async function listFollowing(client: SupabaseClient, userId: string) {
  const { data, error } = await client
    .from('follows')
    .select('following_id, created_at, profile:profiles!follows_following_id_fkey(*)')
    .eq('follower_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return ((data || []) as unknown as FollowingRow[])
    .map((item) => Array.isArray(item.profile) ? item.profile[0] : item.profile)
    .filter(Boolean) as Profile[];
}

export async function listNotifications(client: SupabaseClient, userId: string) {
  const { data, error } = await client
    .from('notifications')
    .select('*, actor:profiles!notifications_actor_id_fkey(*), shared_folder:shared_folders(*)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as AppNotification[];
}

export async function markAllNotificationsRead(client: SupabaseClient, userId: string) {
  const { error } = await client.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', userId).is('read_at', null);
  if (error) throw error;
}
