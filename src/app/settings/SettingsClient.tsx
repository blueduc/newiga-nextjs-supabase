'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchWithTimeout } from '@/lib/async';
import { supabase } from '@/lib/supabase/client';
import { upsertProfile } from '@/services/profiles';
import { clearSupabaseLocalSession } from '@/lib/supabase';
import { useSessionStore } from '@/store/session';
import { saveProcessingSettings } from '@/services/indexing';
import { listFiles, uploadManagedFile } from '@/services/files';

const PRESET_FILES = [
  '场景1.md',
  '场景1.jpg',
  '场景2.md',
  '场景2.jpg',
  '场景3.md',
  '场景3.jpg',
  '场景4.md',
  '场景4.jpg',
  '场景5.md',
  '场景5.jpg',
];
const PROCESSING_RUN_CLIENT_TIMEOUT_MS = 15000;

function presetFileUrl(fileName: string) {
  return `/testfile/${encodeURIComponent(fileName)}`;
}

interface Props {
  initialAutoEnqueue: boolean;
}

export function SettingsClient({ initialAutoEnqueue }: Props) {
  const router = useRouter();
  const { user, profile, setProfile, setSession } = useSessionStore();
  const [displayName, setDisplayName] = useState(profile?.display_name || '');
  const [autoEnqueue, setAutoEnqueue] = useState(initialAutoEnqueue);
  const [message, setMessage] = useState('');
  const [importingPreset, setImportingPreset] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!user || !profile) return;
    const next = await upsertProfile(supabase, { ...profile, display_name: displayName });
    setProfile(next);
    setMessage('已保存');
  }

  async function signOut() {
    await supabase.auth.signOut();
    clearSupabaseLocalSession();
    setSession(null);
    setProfile(null);
    router.replace('/login');
  }

  async function saveProcessingSettingsAction() {
    if (!user) return;
    await saveProcessingSettings(supabase, {
      user_id: user.id,
      auto_enqueue_enabled: autoEnqueue,
    });
    setMessage('标签检索配置已保存');
  }

  async function runWorker() {
    try {
      const response = await fetchWithTimeout(
        '/api/processing/run',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ limit: 5 }),
        },
        PROCESSING_RUN_CLIENT_TIMEOUT_MS,
        '后台处理触发超时，请稍后重试',
      );
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        setMessage(payload.error || '后台处理未启动');
        return;
      }
      const result = (await response.json()) as {
        accepted?: boolean;
        reason?: string;
        background?: boolean;
        processed?: number;
      };
      if (!result.accepted) {
        setMessage(result.reason === 'worker already running' ? '已有后台处理任务正在执行，已跳过本次触发' : '后台处理未启动');
        return;
      }
      setMessage(result.background ? '已触发后台处理，本次任务将在后台继续执行' : `后台处理完成，本次处理 ${result.processed || 0} 个任务`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '后台处理触发失败');
    }
  }

  async function importPresetFiles() {
    if (!user || importingPreset) return;
    setImportingPreset(true);
    setMessage('正在导入预置文件...');
    try {
      const existingFiles = await listFiles(supabase, user.id, 'private');
      const existingNames = new Set(existingFiles.map((file) => file.name));
      const filesToImport = PRESET_FILES.filter((fileName) => !existingNames.has(fileName));

      if (filesToImport.length === 0) {
        setMessage('预置文件已全部导入，无需重复导入');
        return;
      }

      let importedCount = 0;
      for (const fileName of filesToImport) {
        const response = await fetch(presetFileUrl(fileName));
        if (!response.ok) throw new Error(`读取预置文件失败：${fileName}`);
        const blob = await response.blob();
        const file = new File([blob], fileName, { type: blob.type, lastModified: Date.now() });
        await uploadManagedFile(supabase, { userId: user.id, file, scope: 'private' });
        importedCount += 1;
        setMessage(`正在导入预置文件... ${importedCount}/${filesToImport.length}`);
      }

      const skippedCount = PRESET_FILES.length - filesToImport.length;
      setMessage(skippedCount > 0 ? `已导入 ${importedCount} 个预置文件，跳过 ${skippedCount} 个已存在文件` : `已导入 ${importedCount} 个预置文件`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '导入预置文件失败');
    } finally {
      setImportingPreset(false);
    }
  }

  return (
    <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
      <div className="rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm">
        <h1 className="text-3xl font-black">设置</h1>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block text-sm font-bold text-slate-500">用户名</label>
          <input disabled value={profile?.username || ''} className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3" />
          <label className="block text-sm font-bold text-slate-500">显示名称</label>
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-full rounded-2xl border border-slate-200 px-4 py-3 outline-none focus:border-emerald-400" />
          <button className="rounded-2xl bg-emerald-600 px-5 py-3 font-black text-white">保存</button>
          <button type="button" onClick={signOut} className="ml-3 rounded-2xl border border-slate-200 px-5 py-3 font-black text-slate-600">退出登录</button>
        </form>
        {message && <p className="mt-4 text-emerald-600">{message}</p>}
      </div>

      <div className="rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm">
        <h2 className="text-2xl font-black">标签检索后台处理</h2>
        <div className="mt-6 space-y-4">
          <label className="flex items-center justify-between rounded-2xl border border-slate-100 p-4 font-bold">
            上传后自动入队
            <input type="checkbox" checked={autoEnqueue} onChange={(e) => setAutoEnqueue(e.target.checked)} />
          </label>
          <div className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-500">
            上传成功后会直接触发一次 `process`。如果还有未处理任务，也可以在这里手动触发一次后台处理。
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={saveProcessingSettingsAction} className="rounded-2xl bg-emerald-600 px-5 py-3 font-black text-white">保存标签检索配置</button>
            <button type="button" onClick={runWorker} className="rounded-2xl border border-slate-200 px-5 py-3 font-black text-slate-600">处理一批队列</button>
          </div>
        </div>
      </div>

      <div className="rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm lg:col-span-2">
        <h2 className="text-2xl font-black">预置文件导入</h2>
        <p className="mt-3 text-sm leading-6 text-slate-500">
          一键导入 <code>public/testfile</code> 下的测试资料到我的私有资料。已存在同名文件会自动跳过，导入后会按当前标签检索配置入队处理。
        </p>
        <button
          type="button"
          onClick={importPresetFiles}
          disabled={!user || importingPreset}
          className="mt-5 rounded-2xl bg-emerald-600 px-5 py-3 font-black text-white disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          {importingPreset ? '正在导入...' : '一键导入预置文件'}
        </button>
      </div>
    </div>
  );
}
