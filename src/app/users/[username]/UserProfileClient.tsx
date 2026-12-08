'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';
import { Star, UserRound } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { getProfileByUsername } from '@/services/profiles';
import { followUser, isFollowing, unfollowUser } from '@/services/social';
import { listSharedFolders } from '@/services/files';
import { useSessionStore } from '@/store/session';
import type { Profile, SharedFolder } from '@/types';

interface Props {
  username: string;
  initialProfile: Profile | null;
  initialFollowing: boolean;
  initialFolders: SharedFolder[];
}

export function UserProfileClient({ username, initialProfile, initialFollowing, initialFolders }: Props) {
  const { user } = useSessionStore();
  const [profile, setProfile] = useState<Profile | null>(initialProfile);
  const [following, setFollowing] = useState(initialFollowing);
  const [folders, setFolders] = useState<SharedFolder[]>(initialFolders);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    const p = await getProfileByUsername(supabase, username);
    setProfile(p);
    if (!p || !user) return;
    setFollowing(await isFollowing(supabase, user.id, p.id));
    setFolders(await listSharedFolders(supabase, p.id));
  }, [username, user]);

  async function toggleFollow() {
    if (!user || !profile) return;
    try {
      if (following) await unfollowUser(supabase, user.id, profile.id);
      else await followUser(supabase, user.id, profile.id);
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '操作失败');
    }
  }

  if (!profile) return <div className="rounded-[2rem] bg-white p-10 text-center text-slate-400">{message || '未找到该用户'}</div>;
  const isSelf = user?.id === profile.id;
  return (
    <div className="space-y-6">
      <section className="rounded-[2rem] border border-emerald-100 bg-gradient-to-r from-emerald-50 to-white p-8 shadow-sm">
        <div className="flex flex-wrap items-center gap-6"><div className="grid h-24 w-24 place-items-center rounded-full bg-white text-emerald-600 shadow-sm"><UserRound className="h-10 w-10" /></div><div className="flex-1"><h1 className="text-4xl font-black">{profile.display_name || profile.username}</h1><p className="mt-2 text-slate-500">@{profile.username}</p><p className="mt-3 text-slate-600">共享 {folders.length} 个目录</p></div>{!isSelf && <button onClick={toggleFollow} className="rounded-2xl bg-emerald-600 px-8 py-3 font-black text-white"><Star className="mr-2 inline h-4 w-4" />{following ? '已关注' : '关注'}</button>}</div>
      </section>
      <h2 className="text-2xl font-black">共享目录</h2>
      <div className="grid gap-5 md:grid-cols-2">{folders.map((folder) => <Link key={folder.id} href={`/folders/${folder.id}`} className="rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-lg"><h3 className="text-xl font-black">{folder.title}</h3><p className="mt-2 text-sm text-slate-400">/{folder.path}</p><p className="mt-4 text-slate-500">{folder.description || '暂无描述'}</p></Link>)}</div>
    </div>
  );
}
