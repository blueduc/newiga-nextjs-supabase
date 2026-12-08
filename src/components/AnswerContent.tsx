'use client';

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { AiCitation } from '@/types';

const QUOTA_DOC_URL = 'https://www.volcengine.com/docs/87275/2482773?lang=zh';

interface Props {
  answer: string;
  citations?: AiCitation[];
  className?: string;
}

export function AnswerContent({ answer, citations = [], className = '' }: Props) {
  const [hoveredCitation, setHoveredCitation] = useState<{ top: number; left: number; text: string } | null>(null);
  const hoverTimerRef = useRef<number | null>(null);

  const refsMap = useMemo(() => {
    const map = new Map<number, AiCitation>();
    for (const citation of citations) {
      for (const ref of citation.refs || []) {
        map.set(ref, citation);
      }
    }
    return map;
  }, [citations]);

  const parts = useMemo(() => answer.split(/(【资料\d+】)/g), [answer]);
  const quotaError = useMemo(() => {
    try {
      const payload = JSON.parse(answer) as { error?: { message?: string; type?: string } };
      if (payload?.error?.type === 'quota_exceeded' || payload?.error?.message === 'no quota configured for user') {
        return {
          title: '当前用户还没有配置大模型配额',
          description: '请联系管理员在控制台为当前用户配置配额后，再重新发起问答。',
        };
      }
    } catch {
      if (answer.includes('quota_exceeded') || answer.includes('no quota configured for user')) {
        return {
          title: '当前用户还没有配置大模型配额',
          description: '请联系管理员在控制台为当前用户配置配额后，再重新发起问答。',
        };
      }
    }
    return null;
  }, [answer]);

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    };
  }, []);

  function showCitation(target: HTMLSpanElement, text: string) {
    if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    const rect = target.getBoundingClientRect();
    hoverTimerRef.current = window.setTimeout(() => {
      const tooltipWidth = 320;
      const margin = 16;
      const left = Math.max(margin, Math.min(rect.left, window.innerWidth - tooltipWidth - margin));
      const belowTop = rect.bottom + 8;
      const aboveTop = rect.top - 72;
      const top = belowTop + 72 > window.innerHeight - margin ? Math.max(margin, aboveTop) : belowTop;
      setHoveredCitation({ top, left, text });
    }, 80);
  }

  function hideCitation() {
    if (hoverTimerRef.current) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setHoveredCitation(null);
  }

  return (
    <div className={`whitespace-pre-wrap ${className}`.trim()}>
      {quotaError && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">
          <div className="font-bold">{quotaError.title}</div>
          <div className="mt-1">{quotaError.description}</div>
          <a
            href={QUOTA_DOC_URL}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-flex text-sm font-bold text-amber-700 underline underline-offset-2"
          >
            查看配置文档
          </a>
        </div>
      )}
      {!quotaError && (
        <>
      {parts.map((part, index) => {
        const match = part.match(/^【资料(\d+)】$/);
        if (!match) return <Fragment key={`${index}-${part}`}>{part}</Fragment>;

        const ref = Number(match[1]);
        const citation = refsMap.get(ref);
        const title = citation ? [citation.name, citation.path].filter(Boolean).join('\n') : '未找到对应文件';

        return (
          <span
            key={`${index}-${part}`}
            className="cursor-help rounded-lg bg-emerald-50 px-1.5 py-0.5 font-bold text-emerald-700 underline decoration-dotted underline-offset-2"
            onMouseEnter={(event) => showCitation(event.currentTarget, title)}
            onMouseLeave={hideCitation}
          >
            {part}
          </span>
        );
      })}
        </>
      )}
      {hoveredCitation && (
        <div
          className="pointer-events-none fixed z-40 w-[320px] max-w-[calc(100vw-32px)] rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm leading-6 text-slate-600 shadow-2xl"
          style={{ top: hoveredCitation.top, left: hoveredCitation.left }}
        >
          <div className="font-bold text-slate-700">对应文件</div>
          <div className="mt-1 whitespace-pre-wrap break-words">{hoveredCitation.text}</div>
        </div>
      )}
    </div>
  );
}
