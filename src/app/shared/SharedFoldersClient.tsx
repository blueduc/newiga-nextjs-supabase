'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { FolderPlus, FolderOpen } from 'lucide-react';
import { withTimeout } from '@/lib/async';
import { supabase } from '@/lib/supabase/client';
import { createSharedFolder, listSharedFolders } from '@/services/files';
import { useSessionStore } from '@/store/session';
import type { SharedFolder } from '@/types';

interface Props {
  initialFolders: SharedFolder[];
}

export function SharedFoldersClient({ initialFolders }: Props) {
  const { user } = useSessionStore();
  const userId = user?.id;
  const loadRequestRef = useRef(0);
  const hasLoadedDataRef = useRef(true);
  const [folders, setFolders] = useState<SharedFolder[]>(initialFolders);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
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
      const operation = listSharedFolders(supabase, userId);
      const data = silent ? await operation : await withTimeout(operation, 12000, '加载共享目录超时，请重试');
      if (requestId !== loadRequestRef.current) return;
      hasLoadedDataRef.current = true;
      setFolders(data);
      setLoadError('');
    } catch (error) {
      if (requestId !== loadRequestRef.current) return;
      if (silent) {
        console.warn('共享目录自动刷新失败，继续展示旧数据', error);
      } else {
        console.error(error);
        setLoadError(error instanceof Error ? error.message : '加载共享目录失败');
      }
    } finally {
      if (requestId === loadRequestRef.current) setLoading(false);
    }
  }, [userId]);
  useEffect(() => {
    if (!userId) return;
    const reload = () => load({ silent: true }).catch(console.warn);
    window.addEventListener('filebox-folders-changed', reload);
    return () => {
      window.removeEventListener('filebox-folders-changed', reload);
    };
  }, [load, userId]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!userId) {
      setMessage('当前登录状态异常，请重新登录后再试');
      return;
    }
    if (!title.trim()) {
      setMessage('请输入共享目录标题');
      return;
    }

    setBusy(true);
    setMessage('');
    try {
      await createSharedFolder(supabase, userId, title.trim(), description.trim());
      setTitle('');
      setDescription('');
      await load({ silent: true });
      setMessage('共享目录创建成功');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '创建共享目录失败');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]"><section className="space-y-5"><h1 className="text-3xl font-black">共享目录</h1><p className="text-slate-500">这些目录从创建开始就是共享目录，对关注者可见；不支持与私有目录互相转换。</p>{loading ? <div className="rounded-[2rem] bg-white p-10 text-center text-slate-400">正在加载共享目录...</div> : loadError ? <div className="rounded-[2rem] bg-white p-10 text-center"><p className="text-slate-400">{loadError}</p><button onClick={() => load().catch(console.error)} className="mt-3 rounded-2xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-600">重新加载</button></div> : folders.map((folder) => <div key={folder.id} className="rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm"><div className="flex items-start gap-4"><div className="grid h-16 w-16 place-items-center rounded-3xl bg-emerald-50 text-emerald-600"><FolderOpen /></div><div className="flex-1"><h3 className="text-xl font-black">{folder.title}</h3><p className="mt-1 text-sm text-slate-400">/{folder.path}</p><p className="mt-3 text-slate-500">{folder.description || '暂无描述'}</p></div><Link href={`/folders/${folder.id}`} className="rounded-2xl border border-emerald-200 px-4 py-2 font-bold text-emerald-700">查看文件</Link></div></div>)}{!loading && !loadError && folders.length === 0 && <div className="rounded-[2rem] bg-white p-10 text-center text-slate-400">还没有共享目录</div>}</section><form onSubmit={submit} className="h-fit rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm"><FolderPlus className="h-9 w-9 text-emerald-600" /><h2 className="mt-4 text-xl font-black">创建共享目录</h2><input required value={title} onChange={(e) => setTitle(e.target.value)} className="mt-5 w-full rounded-2xl border border-slate-200 px-4 py-3 outline-none focus:border-emerald-400" placeholder="例如 PostgreSQL Notes" /><textarea value={description} onChange={(e) => setDescription(e.target.value)} className="mt-3 h-28 w-full rounded-2xl border border-slate-200 px-4 py-3 outline-none focus:border-emerald-400" placeholder="补充共享目录的用途说明" /><button disabled={busy} className="mt-4 w-full rounded-2xl bg-emerald-600 py-3 font-black text-white disabled:opacity-60">{busy ? '创建中...' : '创建目录'}</button>{message && <p className="mt-3 text-sm text-emerald-600">{message}</p>}</form></div>
  );
}
