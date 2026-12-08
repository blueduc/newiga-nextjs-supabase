import { NextResponse } from 'next/server';
import { withTimeout } from '@/lib/async';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { deleteManagedFile } from '@/services/files';
import type { FileRecord } from '@/types';

export const runtime = 'nodejs';
export const maxDuration = 30;

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 });

  let body: { file?: FileRecord };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '请求格式错误' }, { status: 400 });
  }
  if (!body.file) return NextResponse.json({ error: '缺少文件信息' }, { status: 400 });

  try {
    await withTimeout(
      deleteManagedFile(supabase, body.file),
      20000,
      '删除文件超时，请稍后重试',
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '删除失败' },
      { status: 500 },
    );
  }
}
