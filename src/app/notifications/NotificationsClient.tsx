'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { isAbortLikeError, listNotifications, markAllNotificationsRead } from '@/services/social';
import { useSessionStore } from '@/store/session';
import type { AppNotification } from '@/types';

interface Props {
  initialNotifications: AppNotification[];
}

export function NotificationsClient({ initialNotifications }: Props) {
  const { user } = useSessionStore();
  const userId = user?.id;
  const [items, setItems] = useState<AppNotification[]>(initialNotifications);
  const loadRequestRef = useRef(0);
  const load = useCallback(async () => {
    const requestId = ++loadRequestRef.current;
    if (!userId) return;
    try {
      const next = await listNotifications(supabase, userId);
      if (requestId !== loadRequestRef.current) return;
      setItems(next);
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
  async function markRead() {
    if (!userId) return;
    await markAllNotificationsRead(supabase, userId);
    await load();
    window.dispatchEvent(new CustomEvent('filebox-notification'));
  }
  return (
    <div className="space-y-6"><div className="flex items-center justify-between"><h1 className="text-3xl font-black">通知</h1><button onClick={markRead} className="rounded-2xl border border-emerald-200 px-5 py-3 font-bold text-emerald-700">全部标为已读</button></div><div className="space-y-4">{items.map((item) => <div key={item.id} className="flex items-center gap-5 rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm"><span className={`h-2.5 w-2.5 rounded-full ${item.read_at ? 'bg-slate-200' : 'bg-emerald-500'}`} /><div className="grid h-14 w-14 place-items-center rounded-2xl bg-emerald-50 text-emerald-600"><Bell /></div><div className="flex-1"><div className="font-black">{item.actor?.username || '用户'} 更新了共享资料</div><div className="mt-1 text-sm text-slate-500">{item.file_path || item.shared_folder?.title || item.type}</div></div><time className="text-sm text-slate-400">{new Date(item.created_at).toLocaleString()}</time></div>)}{items.length === 0 && <div className="rounded-[2rem] bg-white p-10 text-center text-slate-400">暂无通知</div>}</div></div>
  );
}
