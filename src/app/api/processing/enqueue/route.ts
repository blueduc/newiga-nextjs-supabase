import { NextResponse } from 'next/server';
import { withTimeout } from '@/lib/async';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { enqueueFileForProcessing } from '@/services/indexing';

export const runtime = 'nodejs';
export const maxDuration = 15;

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 });

  let body: { fileId?: string; force?: boolean };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '请求格式错误' }, { status: 400 });
  }
  if (!body.fileId) return NextResponse.json({ error: '缺少文件 ID' }, { status: 400 });

  try {
    await withTimeout(
      enqueueFileForProcessing(supabase, body.fileId, body.force ?? false),
      10000,
      '文件入队超时，请稍后重试',
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '入队失败' },
      { status: 500 },
    );
  }
}
