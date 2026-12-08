'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, Bell, FileText, FolderOpen } from 'lucide-react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase/client';
import { withTimeout } from '@/lib/async';
import { listFiles, listSharedFolders } from '@/services/files';
import { isAbortLikeError, listNotifications } from '@/services/social';
import { useSessionStore } from '@/store/session';
import type { AppNotification, FileRecord } from '@/types';

interface Props {
  initialFiles: FileRecord[];
  initialFolders: number;
  initialNotifications: AppNotification[];
}

export function DashboardClient({ initialFiles, initialFolders, initialNotifications }: Props) {
  const { user, profile } = useSessionStore();
  const userId = user?.id;
  const loadRequestRef = useRef(0);
  const hasLoadedDataRef = useRef(true);
  const [files, setFiles] = useState<FileRecord[]>(initialFiles);
  const [folders, setFolders] = useState(initialFolders);
  const [notifications, setNotifications] = useState<AppNotification[]>(initialNotifications);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async (options?: { silent?: boolean }) => {
    const requestId = ++loadRequestRef.current;
    if (!userId) {
      if (requestId === loadRequestRef.current) setLoading(false);
      return;
    }
    const silent = Boolean(options?.silent && hasLoadedDataRef.current);
    if (requestId === loadRequestRef.current && !silent) {
      setLoading(true);
      setLoadError('');
    }
    try {
      const coreOperation = Promise.all([listFiles(supabase, userId, 'private'), listSharedFolders(supabase, userId)]);
      const notificationsOperation = listNotifications(supabase, userId)
        .catch((error) => {
          if (isAbortLikeError(error)) return null;
          throw error;
        });
      const [core, n] = silent
        ? await Promise.all([coreOperation, notificationsOperation])
        : await withTimeout(Promise.all([coreOperation, notificationsOperation]), 12000, '加载首页资料超时，请重试');
      const [f, sf] = core;
      if (requestId !== loadRequestRef.current) return;
      hasLoadedDataRef.current = true;
      setFiles(f);
      setFolders(sf.length);
      if (n) setNotifications(n);
      setLoadError('');
    } catch (error) {
      if (requestId !== loadRequestRef.current) return;
      if (silent) {
        console.warn('首页自动刷新失败，继续展示旧数据', error);
      } else {
        console.error(error);
        setLoadError(error instanceof Error ? error.message : '加载首页资料失败');
      }
    } finally {
      if (requestId === loadRequestRef.current) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    const reload = () => load({ silent: true }).catch(console.warn);
    window.addEventListener('filebox-files-changed', reload);
    window.addEventListener('filebox-folders-changed', reload);
    window.addEventListener('filebox-notification', reload);
    return () => {
      window.removeEventListener('filebox-files-changed', reload);
      window.removeEventListener('filebox-folders-changed', reload);
      window.removeEventListener('filebox-notification', reload);
    };
  }, [load, userId]);

  const stats = [
    { label: '我的资料', value: files.length, icon: FileText },
    { label: '共享目录', value: folders, icon: FolderOpen },
    { label: '新通知', value: notifications.filter((n) => !n.read_at).length, icon: Bell },
  ];

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-[2rem] border border-emerald-100 bg-gradient-to-r from-emerald-50 to-sky-50 p-10">
        <h1 className="text-4xl font-black text-slate-950">早上好，{profile?.display_name || profile?.username || '朋友'} 👋</h1>
        <p className="mt-3 text-slate-500">今天想查找哪份资料？</p>
      </div>
      <div className="grid gap-5 md:grid-cols-3">{stats.map((item) => <div key={item.label} className="rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm"><item.icon className="h-8 w-8 text-emerald-600" /><div className="mt-4 text-sm text-slate-500">{item.label}</div><div className="text-4xl font-black">{item.value}</div></div>)}</div>
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <section className="rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm"><div className="mb-4 flex items-center justify-between"><h2 className="text-xl font-black">最近更新</h2><Link href="/files" className="text-sm font-bold text-emerald-600">查看全部</Link></div>{loading ? <p className="py-10 text-center text-slate-400">正在加载资料...</p> : loadError ? <div className="py-10 text-center"><p className="text-slate-400">{loadError}</p><button onClick={() => load().catch(console.error)} className="mt-3 rounded-2xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-600">重新加载</button></div> : files.slice(0, 5).map((file) => <div key={file.id} className="flex items-center justify-between border-t border-slate-100 py-4"><span className="font-semibold">{file.name}</span><span className="text-sm text-slate-400">{new Date(file.updated_at).toLocaleString()}</span></div>)}{!loading && !loadError && files.length === 0 && <p className="py-10 text-center text-slate-400">还没有上传资料</p>}</section>
        <section className="rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm"><Bot className="h-9 w-9 text-emerald-600" /><h2 className="mt-4 text-xl font-black">问问资料</h2><p className="mt-2 text-sm text-slate-500">基于你的文本和图片资料，快速生成回答并附上引用。</p><Link href="/ask" className="mt-8 block rounded-2xl bg-emerald-600 px-5 py-3 text-center font-black text-white">开始提问</Link></section>
      </div>
    </div>
  );
}
