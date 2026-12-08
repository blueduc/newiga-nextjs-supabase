"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Eye,
  FileImage,
  FileText,
  LoaderCircle,
  Trash2,
  X,
} from "lucide-react";
import { fetchWithTimeout } from "@/lib/async";
import { isImageFile } from "@/lib/constants";
import { supabase } from "@/lib/supabase/client";
import { createSignedUrl, downloadFile, readTextFile } from "@/services/files";
import type { AiCitation, FileRecord } from "@/types";

interface Props {
  files: FileRecord[];
  canDelete?: boolean;
  onChanged?: () => void;
  highlightedIds?: string[];
  highlightedCitations?: AiCitation[];
}

const DELETE_CLIENT_TIMEOUT_MS = 25000;

export function FileTable({
  files,
  canDelete,
  onChanged,
  highlightedIds = [],
  highlightedCitations = [],
}: Props) {
  const highlightedSet = useMemo(
    () =>
      new Set([
        ...highlightedIds,
        ...highlightedCitations.map((item) => item.id),
      ]),
    [highlightedCitations, highlightedIds],
  );
  const highlightedRefsMap = useMemo(
    () =>
      new Map(
        highlightedCitations.map((item) => [
          item.id,
          (item.refs || []).slice().sort((a, b) => a - b),
        ]),
      ),
    [highlightedCitations],
  );
  const displayFiles = useMemo(
    () =>
      files
        .map((file, index) => ({ file, index }))
        .sort((a, b) => {
          const aHighlighted = highlightedSet.has(a.file.id) ? 1 : 0;
          const bHighlighted = highlightedSet.has(b.file.id) ? 1 : 0;
          if (aHighlighted !== bHighlighted) return bHighlighted - aHighlighted;
          return a.index - b.index;
        })
        .map((item) => item.file),
    [files, highlightedSet],
  );
  const [previewFileId, setPreviewFileId] = useState<string | null>(null);
  const [previewType, setPreviewType] = useState<"text" | "image" | null>(null);
  const [previewText, setPreviewText] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [hoveredSummary, setHoveredSummary] = useState<{
    fileId: string;
    text: string;
    top: number;
    left: number;
  } | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const previewBodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    };
  }, []);

  const previewFile = previewFileId
    ? displayFiles.find((file) => file.id === previewFileId) || null
    : null;
  const previewIndex = previewFile
    ? displayFiles.findIndex((file) => file.id === previewFile.id)
    : null;

  useEffect(() => {
    if (previewFileId && !previewFile) {
      closePreview();
    }
  }, [previewFile, previewFileId]);

  useEffect(() => {
    if (!previewFile) return;
    const file = previewFile;
    let cancelled = false;

    async function loadPreview() {
      setPreviewText("");
      setPreviewUrl("");
      setPreviewError("");
      setPreviewLoading(true);
      try {
        if (isImageFile(file.mime_type)) {
          const url = await createSignedUrl(supabase, file, 3600);
          if (cancelled) return;
          setPreviewType("image");
          setPreviewUrl(url);
        } else {
          const text = await readTextFile(supabase, file);
          if (cancelled) return;
          setPreviewType("text");
          setPreviewText(text);
        }
      } catch (error) {
        if (cancelled) return;
        console.error(error);
        setPreviewError(
          error instanceof Error ? error.message : "文件预览失败",
        );
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    }

    loadPreview().catch(console.error);
    return () => {
      cancelled = true;
    };
  }, [previewFile]);

  async function remove(file: FileRecord) {
    if (!confirm(`确认删除 ${file.name}？Storage 和索引记录会同步删除。`))
      return;
    try {
      const response = await fetchWithTimeout(
        "/api/files/delete",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ file }),
        },
        DELETE_CLIENT_TIMEOUT_MS,
        "删除文件超时，请稍后重试",
      );
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(payload.error || "删除文件失败");
      }
      onChanged?.();
    } catch (error) {
      alert(error instanceof Error ? error.message : "删除文件失败");
    }
  }

  async function download(file: FileRecord) {
    await downloadFile(supabase, file);
  }

  function preview(file: FileRecord) {
    setPreviewFileId(file.id);
  }

  function closePreview() {
    setPreviewFileId(null);
    setPreviewType(null);
    setPreviewText("");
    setPreviewUrl("");
    setPreviewError("");
    setPreviewLoading(false);
  }

  function goToPreview(index: number) {
    if (index < 0 || index >= displayFiles.length) return;
    setPreviewFileId(displayFiles[index]?.id || null);
  }

  function scrollPreviewByPage(direction: "up" | "down") {
    if (!previewBodyRef.current) return;
    const delta =
      previewBodyRef.current.clientHeight *
      0.85 *
      (direction === "up" ? -1 : 1);
    previewBodyRef.current.scrollBy({ top: delta, behavior: "smooth" });
  }

  function showSummary(file: FileRecord, target: HTMLDivElement) {
    if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    const rect = target.getBoundingClientRect();
    hoverTimerRef.current = window.setTimeout(() => {
      const tooltipWidth = 380;
      const margin = 16;
      const preferredLeft = rect.left;
      const maxLeft = window.innerWidth - tooltipWidth - margin;
      const left = Math.max(margin, Math.min(preferredLeft, maxLeft));
      const belowTop = rect.bottom + 10;
      const aboveTop = rect.top - 220;
      const top =
        belowTop + 220 > window.innerHeight - margin
          ? Math.max(margin, aboveTop)
          : belowTop;
      setHoveredSummary({
        fileId: file.id,
        text: getSummaryText(file),
        top,
        left,
      });
    }, 220);
  }

  function hideSummary() {
    if (hoverTimerRef.current) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setHoveredSummary(null);
  }

  if (files.length === 0)
    return (
      <div className="rounded-[2rem] border border-slate-100 bg-white p-10 text-center text-slate-400">
        暂无资料文件
      </div>
    );
  const statusText: Record<string, string> = {
    pending: "待处理",
    queued: "已入队",
    processing: "处理中",
    ready: "已入库",
    failed: "失败",
    skipped: "已跳过",
  };
  const getSummaryText = (file: FileRecord) =>
    file.summary || "暂无摘要，等待标签处理完成后展示";

  return (
    <div className="overflow-hidden rounded-[2rem] border border-slate-100 bg-white shadow-sm">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-slate-400">
          <tr>
            <th className="px-6 py-4">名称</th>
            <th>大小</th>
            <th>标签处理</th>
            <th>修改时间</th>
            <th className="pr-6 text-right">操作</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {displayFiles.map((file) => (
            <tr
              key={file.id}
              className={
                highlightedSet.has(file.id)
                  ? "bg-emerald-50/70 hover:bg-emerald-50"
                  : "hover:bg-emerald-50/40"
              }
            >
              <td className="px-6 py-4">
                <div className="flex items-center gap-3">
                  {isImageFile(file.mime_type) ? (
                    <FileImage className="text-emerald-500" />
                  ) : (
                    <FileText className="text-slate-500" />
                  )}
                  <div
                    className="min-w-0 max-w-[280px] xl:max-w-[340px]"
                    onMouseEnter={(event) =>
                      showSummary(file, event.currentTarget)
                    }
                    onMouseLeave={hideSummary}
                  >
                    <div className="flex items-center gap-2">
                      <span className="truncate font-semibold text-slate-800">
                        {file.name}
                      </span>
                      {highlightedSet.has(file.id) && (
                        <div className="flex flex-wrap items-center gap-1">
                          {(highlightedRefsMap.get(file.id) || []).map(
                            (ref) => (
                              <span
                                key={`${file.id}-${ref}`}
                                className="rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white"
                              >
                                资料{ref}
                              </span>
                            ),
                          )}
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                            已引用
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </td>
              <td className="text-slate-500">
                {file.size ? `${(file.size / 1024).toFixed(1)} KB` : "-"}
              </td>
              <td>
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                  {statusText[file.processing_status || "pending"]}
                </span>
              </td>
              <td className="text-slate-500">
                {new Date(file.updated_at).toLocaleString()}
              </td>
              <td className="pr-6 text-right">
                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => preview(file)}
                    className="rounded-xl p-2 text-slate-500 hover:bg-slate-50"
                    title="预览文件"
                  >
                    <Eye className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => download(file)}
                    className="rounded-xl p-2 text-slate-500 hover:bg-slate-50"
                    title="下载文件"
                  >
                    <Download className="h-4 w-4" />
                  </button>
                  {canDelete ? (
                    <button
                      onClick={() => remove(file)}
                      className="rounded-xl p-2 text-red-500 hover:bg-red-50"
                      title="删除文件"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {hoveredSummary && (
        <div
          className="pointer-events-none fixed z-40 w-[380px] max-w-[calc(100vw-32px)] rounded-2xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-600 shadow-2xl"
          style={{ top: hoveredSummary.top, left: hoveredSummary.left }}
        >
          <div className="font-bold text-slate-700">文件摘要</div>
          <div className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words pr-1">
            {hoveredSummary.text}
          </div>
        </div>
      )}
      {previewFile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-6">
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-[2rem] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div className="min-w-0">
                <h3 className="truncate text-lg font-black text-slate-900">
                  {previewFile.name}
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  {previewFile.summary || "暂无摘要"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => download(previewFile)}
                  className="rounded-xl p-2 text-slate-500 hover:bg-slate-50"
                  title="下载当前文件"
                >
                  <Download className="h-5 w-5" />
                </button>
                <button
                  onClick={closePreview}
                  className="rounded-xl p-2 text-slate-500 hover:bg-slate-50"
                  title="关闭预览"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div
              ref={previewBodyRef}
              className="min-h-0 flex-1 overflow-auto px-6 py-5"
            >
              {previewLoading ? (
                <div className="flex min-h-64 items-center justify-center gap-2 text-slate-500">
                  <LoaderCircle className="h-5 w-5 animate-spin" />
                  正在加载预览...
                </div>
              ) : previewError ? (
                <div className="rounded-2xl border border-red-100 bg-red-50 p-4 text-sm text-red-600">
                  {previewError}
                </div>
              ) : previewType === "image" && previewUrl ? (
                <Image
                  src={previewUrl}
                  alt={previewFile.name}
                  width={1200}
                  height={800}
                  unoptimized
                  className="mx-auto max-h-[70vh] w-auto rounded-2xl object-contain"
                />
              ) : (
                <pre className="whitespace-pre-wrap break-words rounded-2xl bg-slate-50 p-4 text-sm leading-7 text-slate-700">
                  {previewText || "暂无可预览内容"}
                </pre>
              )}
            </div>
            <div className="border-t border-slate-100 px-6 py-4">
              <div className="flex items-center gap-3">
                {previewType === "text" && (
                  <>
                    <button
                      onClick={() => scrollPreviewByPage("up")}
                      className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                      title="向上翻页"
                    >
                      <ChevronUp className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => scrollPreviewByPage("down")}
                      className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                      title="向下翻页"
                    >
                      <ChevronDown className="h-4 w-4" />
                    </button>
                  </>
                )}
                {displayFiles.length > 1 && previewIndex !== null && (
                  <>
                    <button
                      onClick={() => goToPreview(previewIndex - 1)}
                      disabled={previewIndex === 0}
                      className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                      title="上一份文件"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={displayFiles.length - 1}
                      step={1}
                      value={previewIndex}
                      onChange={(event) =>
                        goToPreview(Number(event.target.value))
                      }
                      className="h-2 w-full cursor-pointer accent-emerald-600"
                    />
                    <button
                      onClick={() => goToPreview(previewIndex + 1)}
                      disabled={previewIndex === displayFiles.length - 1}
                      className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                      title="下一份文件"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </>
                )}
              </div>
              {displayFiles.length > 1 && previewIndex !== null && (
                <div className="mt-2 text-center text-sm text-slate-500">
                  {previewIndex + 1} / {displayFiles.length}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
