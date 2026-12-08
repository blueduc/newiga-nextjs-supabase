"use client";

import { useState } from "react";
import { UserRound } from "lucide-react";
import { upsertProfile } from "@/services/profiles";
import { supabase } from "@/lib/supabase/client";
import { useSessionStore } from "@/store/session";

function getPendingUsername() {
  if (typeof window === "undefined" || !window.localStorage) return "";
  return window.localStorage.getItem("filebox_pending_username") || "";
}

function clearPendingUsername() {
  if (typeof window === "undefined" || !window.localStorage) return;
  window.localStorage.removeItem("filebox_pending_username");
}

export function ProfileSetup() {
  const { user, profile, setProfile } = useSessionStore();
  const [username, setUsername] = useState(getPendingUsername);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  if (!user || profile) return null;

  async function submit() {
    if (!/^[a-zA-Z0-9_-]{3,24}$/.test(username)) {
      setError("用户名需为 3-24 位字母、数字、下划线或短横线");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const data = await upsertProfile(supabase, {
        id: user!.id,
        username,
        display_name: username,
        avatar_url: null,
      });
      clearPendingUsername();
      setProfile(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/20 px-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-[2rem] border border-emerald-100 bg-white p-8 shadow-2xl shadow-emerald-100">
        <div className="mb-5 grid h-14 w-14 place-items-center rounded-3xl bg-emerald-50 text-emerald-600">
          <UserRound />
        </div>
        <h2 className="text-2xl font-black text-slate-950">设置用户名</h2>
        <p className="mt-2 text-sm text-slate-500">
          用户名用于他人搜索和访问你的共享资料。
        </p>
        <input
          className="mt-6 w-full rounded-2xl border border-slate-200 px-4 py-3 outline-none focus:border-emerald-400"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="例如 liu_notes"
        />
        {error && <p className="mt-3 text-sm text-red-500">{error}</p>}
        <button
          onClick={submit}
          disabled={saving}
          className="mt-5 w-full rounded-2xl bg-emerald-600 px-4 py-3 font-bold text-white shadow-lg shadow-emerald-100 transition hover:bg-emerald-700 disabled:opacity-60"
        >
          {saving ? "保存中..." : "保存并进入"}
        </button>
      </div>
    </div>
  );
}
