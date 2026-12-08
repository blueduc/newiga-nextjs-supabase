import { NextResponse } from 'next/server';
import { withTimeout } from '@/lib/async';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { processPendingFiles } from '@/services/indexing';

export const runtime = 'nodejs';
export const maxDuration = 15;

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 });

  let body: { limit?: number } = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  try {
    const result = await withTimeout(
      processPendingFiles(supabase, body.limit ?? 5),
      10000,
      '后台处理触发超时，请稍后重试',
    );
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '后台处理失败' },
      { status: 500 },
    );
  }
}
