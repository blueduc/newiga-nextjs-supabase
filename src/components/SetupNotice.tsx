"use client";

import { AlertCircle } from "lucide-react";
import { isSupabaseConfigured, supabaseConfigError } from "@/lib/supabase";

export function SetupNotice() {
  if (isSupabaseConfigured) return null;
  return (
    <div className="mb-4 flex items-start gap-3 rounded-3xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <div>{supabaseConfigError || "当前还没有配置 Supabase 环境变量"}。</div>
    </div>
  );
}
