'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Bot, Copy, Sparkles } from 'lucide-react';
import { AnswerContent } from '@/components/AnswerContent';
import { FileTable } from '@/components/FileTable';
import { fetchWithTimeout, withTimeout } from '@/lib/async';
import { createNdjsonParser } from '@/lib/stream';
import { supabase } from '@/lib/supabase/client';
import { listAccessibleFiles, listFiles } from '@/services/files';
import { useSessionStore } from '@/store/session';
import type { AiCitation, FileRecord, FileScope } from '@/types';

const scopes: { label: string; value: FileScope | 'all' }[] = [
  { label: '我的私有资料', value: 'private' },
  { label: '我的共享资料 / 关注资料', value: 'shared' },
  { label: '全部可访问资料', value: 'all' },
];
// 流式响应下这个超时只覆盖“拿到响应头”之前，正文边收边渲染不受它限制。
const ASK_CLIENT_TIMEOUT_MS = 90000;

interface Props {
  initialFiles: FileRecord[];
}

export function AskClient({ initialFiles }: Props) {
  const { user } = useSessionStore();
  const userId = user?.id;
  const loadRequestRef = useRef(0);
  const hasLoadedDataRef = useRef(true);
  const [scope, setScope] = useState<FileScope | 'all'>('private');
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
  const isInitialScopeRef = useRef(true);

  const load = useCallback(async (options?: { silent?: boolean }) => {
    const requestId = ++loadRequestRef.current;
    if (!userId) {
      if (requestId === loadRequestRef.current) {
        setLoading(false);
        setFiles([]);
      }
      return;
    }
    const silent = Boolean(options?.silent && hasLoadedDataRef.current);
    if (requestId === loadRequestRef.current && !silent) {
      setLoading(true);
      setLoadError('');
    }
    try {
      const operation =
        scope === 'private'
          ? listFiles(supabase, userId, 'private')
          : listAccessibleFiles(supabase, scope === 'all' ? undefined : scope);
      const data = silent ? await operation : await withTimeout(operation, 12000, '加载资料范围超时，请重试');
      if (requestId !== loadRequestRef.current) return;
      hasLoadedDataRef.current = true;
      setFiles(data);
      setLoadError('');
    } catch (error) {
      if (requestId !== loadRequestRef.current) return;
      if (silent) {
        console.warn('资料范围自动刷新失败，继续展示旧数据', error);
      } else {
        console.error(error);
        setLoadError(error instanceof Error ? error.message : '加载资料范围失败');
      }
    } finally {
      if (requestId === loadRequestRef.current) setLoading(false);
    }
  }, [scope, userId]);

  useEffect(() => {
    if (isInitialScopeRef.current) {
      isInitialScopeRef.current = false;
      return;
    }
    load().catch(console.error);
  }, [load]);

  useEffect(() => {
    if (!userId) return;
    const reload = () => load({ silent: true }).catch(console.warn);
    window.addEventListener('filebox-files-changed', reload);
    return () => {
      window.removeEventListener('filebox-files-changed', reload);
    };
  }, [load, userId]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setAnswer('');
    setProgress('正在生成回答...');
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
        throw new Error(payload?.error || '生成失败');
      }
      if (!response.body) throw new Error('生成失败：服务端没有返回内容');

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const feed = createNdjsonParser();
      let streamed = '';
      let failure = '';

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        for (const event of feed(decoder.decode(value, { stream: true }))) {
          if (event.type === 'progress') {
            setProgress(event.message);
          } else if (event.type === 'retrieved') {
            setCitations(event.citations);
            setRetrievedIds(event.citations.map((item) => item.id));
          } else if (event.type === 'delta') {
            streamed += event.text;
            setProgress('');
            setAnswer(streamed);
          } else if (event.type === 'done') {
            setCitations(event.citations);
            setRetrievedIds(event.citations.map((item) => item.id));
            setRetrievalOnly(event.retrievalOnly);
          } else if (event.type === 'error') {
            failure = event.error;
          }
        }
      }

      // 错误是在响应头发出之后才发现的，只能以事件形式回来，这里再抛出去统一处理
      if (failure) throw new Error(failure);
    } catch (err) {
      setAnswer(err instanceof Error ? err.message : '生成失败');
    } finally {
      setProgress('');
      setBusy(false);
    }
  }
  const visibleFiles = retrievalOnly
    ? files.filter((file) => citations.some((item) => item.id === file.id))
    : files;
  const showInitialLoading = loading && files.length === 0;
  const showBlockingError = Boolean(loadError) && files.length === 0;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <section className="space-y-6">
        <div>
          <h1 className="text-3xl font-black">资料问答</h1>
          <p className="mt-2 text-slate-500">基于你有权限访问的资料生成回答。</p>
        </div>

        <div className="rounded-[2rem] border border-slate-100 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap gap-3">
            {scopes.map((item) => (
              <button
                key={item.value}
                onClick={() => setScope(item.value)}
                className={`rounded-2xl border px-4 py-3 text-sm font-bold transition ${
                  scope === item.value ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-slate-100 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <p className="mt-4 text-xs leading-6 text-slate-400">首版仅支持文本和图片资料，问答会优先检索最相关的资料文件。</p>
        </div>

        {(retrievalOnly || citations.length > 0) && (
          <div className="rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            {retrievalOnly
              ? (citations.length > 0
                ? `已为你检索到 ${citations.length} 个相关文件，下面仅展示命中的文件。`
                : '当前页面没有命中的文件，下面展示为空列表。')
              : `本次回答引用了 ${citations.length} 个文件，已在下方列表中按“资料编号”高亮显示。`}
          </div>
        )}

        {showInitialLoading ? (
          <div className="rounded-[2rem] border border-slate-100 bg-white p-10 text-center text-slate-400">正在加载资料范围...</div>
        ) : showBlockingError ? (
          <div className="rounded-[2rem] border border-slate-100 bg-white p-10 text-center">
            <p className="text-slate-400">{loadError}</p>
            <button onClick={() => load().catch(console.error)} className="mt-3 rounded-2xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-600">
              重新加载
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {loadError && (
              <div className="rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-700">
                自动刷新失败，当前继续展示上一次加载的数据。
                <button onClick={() => load().catch(console.error)} className="ml-2 font-bold underline underline-offset-2">立即重试</button>
              </div>
            )}
            <FileTable
              files={visibleFiles}
              highlightedIds={citations.length > 0 ? [] : retrievedIds}
              highlightedCitations={citations}
            />
          </div>
        )}
      </section>

      <aside className="space-y-5">
        <form onSubmit={submit} className="rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm">
          <Bot className="h-8 w-8 text-emerald-600" />
          <h2 className="mt-3 text-xl font-black">问问这些资料</h2>
          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            className="mt-4 h-28 w-full rounded-2xl border border-slate-200 p-4 outline-none focus:border-emerald-400"
            placeholder="输入你的问题，例如：总结这些资料里的 RLS 要点"
          />
          <button disabled={busy || !question} className="mt-3 w-full rounded-2xl bg-emerald-600 py-3 font-black text-white disabled:opacity-60">
            <Sparkles className="mr-2 inline h-4 w-4" />
            {busy ? '生成中...' : '生成回答'}
          </button>
          {busy && progress && <p className="mt-3 text-sm text-slate-500">{progress}</p>}
        </form>

        {answer && (
          <article className="rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-black">
                <Bot className="mr-2 inline text-emerald-600" />
                AI 回答
              </h2>
              <button onClick={() => navigator.clipboard.writeText(answer)} className="rounded-xl p-2 hover:bg-slate-50">
                <Copy className="h-4 w-4" />
              </button>
            </div>
            <AnswerContent answer={answer} citations={citations} className="mt-4 text-sm leading-8 text-slate-700" />
          </article>
        )}
      </aside>
    </div>
  );
}
