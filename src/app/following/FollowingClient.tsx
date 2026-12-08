'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { UserRound } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { isAbortLikeError, listFollowing, listNotifications } from '@/services/social';
import { useSessionStore } from '@/store/session';
import type { AppNotification, Profile } from '@/types';

interface Props {
  initialFollowing: Profile[];
  initialNotifications: AppNotification[];
}

export function FollowingClient({ initialFollowing, initialNotifications }: Props) {
  const { user } = useSessionStore();
  const userId = user?.id;
  const [users, setUsers] = useState<Profile[]>(initialFollowing);
  const [updates, setUpdates] = useState<AppNotification[]>(initialNotifications);
  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const [u, n] = await Promise.all([
        listFollowing(supabase, userId),
        listNotifications(supabase, userId).catch((error) => {
          if (isAbortLikeError(error)) return [];
          throw error;
        }),
      ]);
      setUsers(u);
      setUpdates(n);
    } catch (error) {
      if (isAbortLikeError(error)) return;
      console.error(error);
    }
  }, [userId]);
  useEffect(() => {
    const reload = () => load().catch(console.warn);
    window.addEventListener('filebox-notification', reload);
    return () => window.removeEventListener('filebox-notification', reload);
  }, [load]);
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]"><section className="rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm"><h1 className="text-2xl font-black">我关注的人</h1><div className="mt-6 space-y-4">{users.map((item) => <Link key={item.id} href={`/users/${item.username}`} className="flex items-center gap-4 rounded-3xl border border-slate-100 p-4 transition hover:bg-emerald-50"><div className="grid h-14 w-14 place-items-center rounded-full bg-emerald-50 text-emerald-600"><UserRound /></div><div><div className="font-black">{item.display_name || item.username}</div><div className="text-sm text-slate-400">@{item.username}</div></div><span className="ml-auto rounded-xl bg-slate-50 px-3 py-1 text-sm text-slate-500">已关注</span></Link>)}{users.length === 0 && <p className="py-10 text-center text-slate-400">通过顶部搜索用户名来关注用户</p>}</div></section><aside className="rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm"><h2 className="text-xl font-black">最近更新</h2><div className="mt-5 space-y-4">{updates.slice(0, 5).map((n) => <div key={n.id} className="border-b border-slate-100 pb-4"><div className="font-bold">{n.actor?.username || '用户'} 更新了资料</div><div className="text-sm text-slate-400">{n.file_path}</div></div>)}</div></aside></div>
  );
}
