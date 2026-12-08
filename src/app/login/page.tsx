'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LockKeyhole, Mail, UploadCloud, Star, Bot, type LucideIcon } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { SetupNotice } from '@/components/SetupNotice';
import { isSupabaseConfigured, supabaseConfigError } from '@/lib/supabase';
import { supabase } from '@/lib/supabase/client';
import { DEFAULT_USER_EMAIL, DEFAULT_USER_PASSWORD, DEFAULT_USER_USERNAME } from '@/services/seedUser';
import { upsertProfile } from '@/services/profiles';

const features: { text: string; icon: LucideIcon }[] = [
  { text: '上传与整理资料', icon: UploadCloud },
  { text: '关注共享内容', icon: Star },
  { text: '基于资料智能问答', icon: Bot },
];

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  function goHome() {
    router.replace('/');
    router.refresh();
  }

  async function useDefaultUser() {
    if (!isSupabaseConfigured) {
      setMessage(supabaseConfigError || '请先接入环境变量后再使用默认测试账号');
      return;
    }
    setBusy(true);
    setMessage('正在登录默认测试账号...');
    try {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: DEFAULT_USER_EMAIL,
        password: DEFAULT_USER_PASSWORD,
      });
      let error = signInError;
      if (error && error.message === 'Invalid login credentials') {
        setMessage('默认测试账号不存在，正在注册...');
        const { error: signUpError } = await supabase.auth.signUp({
          email: DEFAULT_USER_EMAIL,
          password: DEFAULT_USER_PASSWORD,
          options: {
            data: { username: DEFAULT_USER_USERNAME },
          },
        });
        if (signUpError && !/already registered/i.test(signUpError.message)) throw signUpError;
        localStorage.setItem('filebox_pending_username', DEFAULT_USER_USERNAME);
        ({ error } = await supabase.auth.signInWithPassword({
          email: DEFAULT_USER_EMAIL,
          password: DEFAULT_USER_PASSWORD,
        }));
      }
      if (error) throw error;
      const { data: sessionData } = data?.session ? { data } : await supabase.auth.getSession();
      const userId = sessionData.session?.user.id;
      if (userId) {
        await upsertProfile(supabase, {
          id: userId,
          username: DEFAULT_USER_USERNAME,
          display_name: DEFAULT_USER_USERNAME,
          avatar_url: null,
        });
        localStorage.removeItem('filebox_pending_username');
      }
      setEmail(DEFAULT_USER_EMAIL);
      setPassword(DEFAULT_USER_PASSWORD);
      setMessage('默认测试账号登录成功，正在进入资料盒子。');
      goHome();
    } catch (err) {
      const message = err instanceof Error ? err.message : '默认测试账号初始化失败';
      setMessage(message === 'Failed to fetch'
        ? '无法创建或登录默认测试账号。请检查 Supabase Auth/CORS 配置是否可用。'
        : message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!isSupabaseConfigured) {
      setMessage(supabaseConfigError || '请先接入环境变量后再登录或注册');
      return;
    }
    if (mode === 'register' && !/^[a-zA-Z0-9_-]{3,24}$/.test(username)) {
      setMessage('用户名需为 3-24 位字母、数字、下划线或短横线');
      return;
    }
    if (password.length < 6) {
      setMessage('密码至少需要 6 位');
      return;
    }
    setBusy(true);
    setMessage('');
    const { error, data } = mode === 'register'
      ? await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { username },
          },
        })
      : await supabase.auth.signInWithPassword({
          email,
          password,
        });
    if (!error && mode === 'register') localStorage.setItem('filebox_pending_username', username);
    setBusy(false);
    if (error) {
      const message = error.message === 'Failed to fetch'
        ? '无法连接 Supabase Auth。请检查 NEXT_PUBLIC_SUPABASE_URL 是否是 Supabase 项目地址，并确认 Auth/CORS 允许当前前端域名。'
        : error.message;
      setMessage(message);
      return;
    }
    if (mode === 'register' && !data.session) {
      setMessage('注册成功，但当前 Supabase 仍开启了邮箱确认。请在 Auth 配置里关闭 Confirm email，或完成邮箱验证。');
      return;
    }
    setMessage(mode === 'register' ? '注册成功，正在进入资料盒子。' : '登录成功，正在进入资料盒子。');
    goHome();
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-white to-sky-50">
      <div className="mx-auto grid min-h-screen max-w-6xl grid-cols-1 items-center gap-10 px-6 py-10 lg:grid-cols-2">
        <div>
          <BrandLogo />
          <h1 className="mt-14 text-5xl font-black leading-tight text-slate-950">把资料收好，<br />让 <span className="text-emerald-600">AI</span> 帮你找。</h1>
          <div className="mt-10 space-y-5">
            {features.map(({ text, icon: Icon }) => <div key={text} className="flex items-center gap-4"><div className="grid h-12 w-12 place-items-center rounded-2xl bg-white text-emerald-600 shadow-sm"><Icon /></div><span className="font-bold text-slate-700">{text}</span></div>)}
          </div>
        </div>
        <div className="rounded-[2rem] border border-slate-100 bg-white p-8 shadow-2xl shadow-emerald-100/60">
          <SetupNotice />
          <h2 className="text-center text-3xl font-black">{mode === 'login' ? '欢迎回来' : '创建账号'}</h2>
          <p className="mt-2 text-center text-slate-500">{mode === 'login' ? '使用邮箱和密码登录你的资料盒子' : '注册后即可收纳和共享资料'}</p>
          <div className="mt-6 grid grid-cols-2 rounded-2xl bg-slate-50 p-1 text-sm font-bold">
            <button type="button" onClick={() => setMode('login')} className={`rounded-xl py-2 transition ${mode === 'login' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500'}`}>账号登录</button>
            <button type="button" onClick={() => setMode('register')} className={`rounded-xl py-2 transition ${mode === 'register' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500'}`}>账号注册</button>
          </div>
          <form onSubmit={submit} className="mt-8 space-y-4">
            <div className="relative"><Mail className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" /><input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-2xl border border-slate-200 px-12 py-4 outline-none focus:border-emerald-400" placeholder="name@example.com" /></div>
            {mode === 'register' && <input required value={username} onChange={(e) => setUsername(e.target.value)} className="w-full rounded-2xl border border-slate-200 px-4 py-4 outline-none focus:border-emerald-400" placeholder="设置用户名，例如 liu_notes" />}
            <div className="relative"><LockKeyhole className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" /><input required minLength={6} type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded-2xl border border-slate-200 px-12 py-4 outline-none focus:border-emerald-400" placeholder="请输入密码，至少 6 位" /></div>
            <button disabled={busy || !isSupabaseConfigured} className="w-full rounded-2xl bg-emerald-600 py-4 font-black text-white shadow-lg shadow-emerald-100 transition hover:bg-emerald-700 disabled:opacity-60">{busy ? '提交中...' : mode === 'login' ? '登录账号' : '注册账号'}</button>
          </form>
          <button type="button" onClick={useDefaultUser} disabled={busy || !isSupabaseConfigured} className="mt-3 w-full rounded-2xl border border-emerald-100 bg-emerald-50 py-3 text-sm font-black text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-60">
            使用默认测试账号（user1@test.com）
          </button>
          {message && <p className="mt-5 rounded-2xl bg-emerald-50 p-4 text-center text-sm text-emerald-700">{message}</p>}
          <p className="mt-8 text-center text-xs text-slate-400">轻量、安全、专注资料管理</p>
        </div>
      </div>
    </div>
  );
}
