'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { FileUploader } from '@/components/FileUploader';
import { withTimeout } from '@/lib/async';
import { FileTable } from '@/components/FileTable';
import { supabase } from '@/lib/supabase/client';
import { DEFAULT_USER_EMAIL } from '@/services/seedUser';
import { listFiles } from '@/services/files';
import { useSessionStore } from '@/store/session';
import type { FileRecord } from '@/types';

interface Props {
  initialFiles: FileRecord[];
}

export function MyFilesClient({ initialFiles }: Props) {
  const { user } = useSessionStore();
  const userId = user?.id;
  const loadRequestRef = useRef(0);
  const hasLoadedDataRef = useRef(true);
  const [files, setFiles] = useState<FileRecord[]>(initialFiles);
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
      const data = silent
        ? await listFiles(supabase, userId, 'private')
        : await withTimeout(listFiles(supabase, userId, 'private'), 12000, '加载资料列表超时，请重试');
      if (requestId !== loadRequestRef.current) return;
      hasLoadedDataRef.current = true;
      setFiles(data);
      setLoadError('');
    } catch (error) {
      if (requestId !== loadRequestRef.current) return;
      if (silent) {
        console.warn('资料列表自动刷新失败，继续展示旧数据', error);
      } else {
        console.error(error);
        setLoadError(error instanceof Error ? error.message : '加载资料列表失败');
      }
    } finally {
      if (requestId === loadRequestRef.current) setLoading(false);
    }
  }, [userId]);
  useEffect(() => {
    if (!userId) return;
    const reload = () => load({ silent: true }).catch(console.warn);
    window.addEventListener('filebox-files-changed', reload);
    return () => {
      window.removeEventListener('filebox-files-changed', reload);
    };
  }, [load, userId]);
  if (!userId) return null;
  const showInitialLoading = loading && files.length === 0;
  const showBlockingError = Boolean(loadError) && files.length === 0;
  const uploadDisabled = user.email === DEFAULT_USER_EMAIL;
  const uploadDisabledMessage = '默认测试账号 user1 已禁用文件上传功能，上传功能需要自行注册账号后开放。';
  return <div className="space-y-6"><div><h1 className="text-3xl font-black">我的资料</h1><p className="mt-2 text-slate-500">私有资料仅自己可见，上传时会同步写入文件索引。</p></div><FileUploader userId={user.id} scope="private" disabled={uploadDisabled} disabledMessage={uploadDisabledMessage} onUploaded={() => { load({ silent: true }).catch(console.warn); }} />{showInitialLoading ? <div className="rounded-[2rem] border border-slate-100 bg-white p-10 text-center text-slate-400">正在加载资料...</div> : showBlockingError ? <div className="rounded-[2rem] border border-slate-100 bg-white p-10 text-center"><p className="text-slate-400">{loadError}</p><button onClick={() => load().catch(console.error)} className="mt-3 rounded-2xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-600">重新加载</button></div> : <div className="space-y-3"><FileTable files={files} canDelete onChanged={() => { load({ silent: true }).catch(console.warn); }} /></div>}</div>;
}
