'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Bot, FolderOpen } from 'lucide-react';
import { AnswerContent } from '@/components/AnswerContent';
import { FileUploader } from '@/components/FileUploader';
import { FileTable } from '@/components/FileTable';
import { fetchWithTimeout, withTimeoutRetry } from '@/lib/async';
import { supabase } from '@/lib/supabase/client';
import { getFolderFiles, getSharedFolder } from '@/services/files';
import { DEFAULT_USER_EMAIL } from '@/services/seedUser';
import { useSessionStore } from '@/store/session';
import type { AiCitation, FileRecord, SharedFolder } from '@/types';

interface Props {
  folderId: string;
  initialFolder: SharedFolder | null;
  initialFiles: FileRecord[];
}

const ASK_CLIENT_TIMEOUT_MS = 90000;

export function FolderDetailClient({ folderId, initialFolder, initialFiles }: Props) {
  const { user } = useSessionStore();
  const userId = user?.id;
  const loadRequestRef = useRef(0);
  const hasLoadedDataRef = useRef(true);
  const [folder, setFolder] = useState<SharedFolder | null>(initialFolder);
  const [files, setFiles] = useState<FileRecord[]>(initialFiles);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [citations, setCitations] = useState<AiCitation[]>([]);
  const [retrievedIds, setRetrievedIds] = useState<string[]>([]);
  const [retrievalOnly, setRetrievalOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const load = useCallback(async (options?: { silent?: boolean }) => {
    const requestId = ++loadRequestRef.current;
    const silent = Boolean(options?.silent && hasLoadedDataRef.current);
    if (requestId === loadRequestRef.current && !silent) {
      setLoading(true);
      setLoadError('');
    }
    try {
      const request = Promise.all([
        silent ? getSharedFolder(supabase, folderId) : withTimeoutRetry(() => getSharedFolder(supabase, folderId), 8000, '加载目录信息超时，请重试', 1),
        silent ? getFolderFiles(supabase, folderId) : withTimeoutRetry(() => getFolderFiles(supabase, folderId), 8000, '加载目录文件超时，请重试', 1),
      ]);
      const [f, nextFiles] = await request;
      if (requestId !== loadRequestRef.current) return;
      hasLoadedDataRef.current = true;
      setFolder(f);
      setFiles(nextFiles);
      setLoadError('');
    } catch (error) {
      if (requestId !== loadRequestRef.current) return;
      if (silent) {
        console.warn('目录文件自动刷新失败，继续展示旧数据', error);
      } else {
        console.error(error);
        setLoadError(error instanceof Error ? error.message : '加载目录失败');
      }
    } finally {
      if (requestId === loadRequestRef.current) setLoading(false);
    }
  }, [folderId]);
  useEffect(() => {
    const reload = () => load({ silent: true }).catch(console.warn);
    window.addEventListener('filebox-files-changed', reload);
    return () => {
      window.removeEventListener('filebox-files-changed', reload);
    };
  }, [load]);
  async function ask(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setProgress('正在生成回答...');
    setAnswer('');
    setCitations([]);
    setRetrievedIds([]);
    setRetrievalOnly(false);
    try {
      const response = await fetchWithTimeout(
        '/api/ask',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question, files }),
        },
        ASK_CLIENT_TIMEOUT_MS,
        '生成回答超时，请缩小资料范围或稍后重试',
      );
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error || '提问失败');
      }
      const result = (await response.json()) as {
        answer: string;
        citations: AiCitation[];
        retrievalOnly?: boolean;
      };
      setAnswer(result.answer);
      setCitations(result.citations);
      setRetrievedIds(result.citations.map((item) => item.id));
      setRetrievalOnly(Boolean(result.retrievalOnly));
    } catch (err) {
      setAnswer(err instanceof Error ? err.message : '提问失败');
    } finally {
      setProgress('');
      setBusy(false);
    }
  }
  const visibleFiles = retrievalOnly
    ? files.filter((file) => citations.some((item) => item.id === file.id))
    : files;
  const showInitialLoading = loading && !folder && files.length === 0;
  const showBlockingError = Boolean(loadError) && !folder && files.length === 0;
  if (showInitialLoading) return <div className="rounded-[2rem] bg-white p-10 text-center text-slate-400">正在加载目录...</div>;
  if (showBlockingError) return <div className="rounded-[2rem] bg-white p-10 text-center"><p className="text-slate-400">{loadError}</p><button onClick={() => load().catch(console.error)} className="mt-3 rounded-2xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-600">重新加载</button></div>;
  if (!folder) return <div className="rounded-[2rem] bg-white p-10 text-center text-slate-400">目录不存在或暂无权限</div>;
  const canManage = userId === folder.owner_id;
  const uploadDisabled = user?.email === DEFAULT_USER_EMAIL;
  const uploadDisabledMessage = '默认测试账号 user1 已禁用文件上传功能，上传功能需要自行注册账号后开放。';
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <section className="space-y-6">
        <div className="flex items-center gap-5">
          <div className="grid h-20 w-20 place-items-center rounded-[2rem] bg-emerald-50 text-emerald-600">
            <FolderOpen className="h-10 w-10" />
          </div>
          <div>
            <h1 className="text-3xl font-black">{folder.title}</h1>
            <p className="text-slate-400">/{folder.path}</p>
          </div>
        </div>
        {canManage && <FileUploader userId={folder.owner_id} scope="shared" sharedFolder={folder} disabled={uploadDisabled} disabledMessage={uploadDisabledMessage} onUploaded={() => { load({ silent: true }).catch(console.warn); }} />}
        {(retrievalOnly || citations.length > 0) && (
          <div className="rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            {retrievalOnly
              ? (citations.length > 0
                ? `已为你检索到 ${citations.length} 个相关文件，下面仅展示命中的文件。`
                : '当前目录没有命中的文件，下面展示为空列表。')
              : `本次回答引用了 ${citations.length} 个文件，已在下方列表中按“资料编号”高亮显示。`}
          </div>
        )}
        {loadError && (
          <div className="rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-700">
            自动刷新失败，当前继续展示上一次加载的数据。
            <button onClick={() => load().catch(console.error)} className="ml-2 font-bold underline underline-offset-2">立即重试</button>
          </div>
        )}
        <FileTable
          files={visibleFiles}
          canDelete={canManage}
          onChanged={() => { load({ silent: true }).catch(console.warn); }}
          highlightedIds={citations.length > 0 ? [] : retrievedIds}
          highlightedCitations={citations}
        />
      </section>

      <aside className="space-y-5">
        <form onSubmit={ask} className="rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm">
          <Bot className="h-8 w-8 text-emerald-600" />
          <h2 className="mt-3 text-xl font-black">问问这个目录</h2>
          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            className="mt-4 h-28 w-full rounded-2xl border border-slate-200 p-4 outline-none focus:border-emerald-400"
            placeholder="例如：这批资料的重点是什么？"
          />
          <button disabled={busy || !question} className="mt-3 w-full rounded-2xl bg-emerald-600 py-3 font-black text-white disabled:opacity-60">
            {busy ? '生成中...' : '提问'}
          </button>
          {busy && progress && <p className="mt-3 text-sm text-slate-500">{progress}</p>}
        </form>

        {answer && (
          <div className="rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm">
            <h3 className="font-black">AI 回答</h3>
            <AnswerContent answer={answer} citations={citations} className="mt-3 text-sm leading-7 text-slate-600" />
          </div>
        )}
      </aside>
    </div>
  );
}
