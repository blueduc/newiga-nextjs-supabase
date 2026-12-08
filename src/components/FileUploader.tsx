"use client";

import { useRef, useState } from "react";
import { UploadCloud } from "lucide-react";
import { ACCEPTED_UPLOAD_TYPES } from "@/lib/constants";
import type { FileScope, SharedFolder } from "@/types";
import { supabase } from "@/lib/supabase/client";
import { uploadManagedFile } from "@/services/files";

interface Props {
  userId: string;
  scope: FileScope;
  sharedFolder?: SharedFolder;
  disabled?: boolean;
  disabledMessage?: string;
  onUploaded: () => void;
}

export function FileUploader({
  userId,
  scope,
  sharedFolder,
  disabled = false,
  disabledMessage,
  onUploaded,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [dragging, setDragging] = useState(false);

  async function upload(files?: FileList | File[] | null) {
    if (disabled) {
      setMessage(disabledMessage || "当前账号不可上传文件");
      return;
    }
    const items = Array.from(files || []);
    if (items.length === 0) return;
    setBusy(true);
    setMessage("");
    try {
      let successCount = 0;
      const failedFiles: string[] = [];
      for (const file of items) {
        try {
          await uploadManagedFile(supabase, { userId, file, scope, sharedFolder });
          successCount += 1;
        } catch (err) {
          console.error(err);
          failedFiles.push(file.name);
        }
      }

      if (successCount > 0) await onUploaded();

      if (failedFiles.length === 0) {
        setMessage(
          items.length === 1
            ? "上传成功，Storage 与文件索引已同步"
            : `成功上传 ${successCount} 个文件，Storage 与文件索引已同步`,
        );
      } else if (successCount > 0) {
        setMessage(
          `成功上传 ${successCount} 个文件，失败 ${failedFiles.length} 个：${failedFiles.slice(0, 3).join("、")}${failedFiles.length > 3 ? " 等" : ""}`,
        );
      } else {
        setMessage(
          `上传失败：${failedFiles.slice(0, 3).join("、")}${failedFiles.length > 3 ? " 等" : ""}`,
        );
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "上传失败");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div
      className={`rounded-[2rem] border border-dashed p-8 text-center transition ${disabled ? "border-slate-200 bg-slate-50" : dragging ? "border-emerald-500 bg-emerald-100" : "border-emerald-300 bg-emerald-50/60"}`}
      onDragOver={(event) => {
        event.preventDefault();
        if (disabled) return;
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (disabled) {
          setMessage(disabledMessage || "当前账号不可上传文件");
          return;
        }
        upload(event.dataTransfer.files).catch(console.error);
      }}
    >
      <input
        ref={inputRef}
        className="hidden"
        type="file"
        multiple
        disabled={disabled}
        accept={ACCEPTED_UPLOAD_TYPES.join(",")}
        onChange={(e) => upload(e.target.files).catch(console.error)}
      />
      <UploadCloud className={`mx-auto h-10 w-10 ${disabled ? "text-slate-400" : "text-emerald-600"}`} />
      <div className="mt-3 text-lg font-bold text-slate-900">
        拖拽多个文件到这里，或点击批量上传
      </div>
      <p className="mt-1 text-sm text-slate-500">
        首版支持批量上传 Text / Markdown / JSON / PNG / JPG / WebP
      </p>
      <p className="mx-auto mt-2 max-w-2xl text-xs leading-5 text-slate-500">
        文件名建议只使用中英文、数字、半角点号、短横线和下划线，避免使用空格、全角标点和括号等。
      </p>
      <button
        disabled={busy || disabled}
        onClick={() => inputRef.current?.click()}
        className="mt-5 rounded-2xl bg-emerald-600 px-5 py-2.5 font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
      >
        {busy ? "上传中..." : disabled ? "文件上传已禁用" : "选择文件"}
      </button>
      {disabled && disabledMessage && <p className="mt-3 text-sm text-slate-500">{disabledMessage}</p>}
      {message && <p className="mt-3 text-sm text-slate-500">{message}</p>}
    </div>
  );
}
