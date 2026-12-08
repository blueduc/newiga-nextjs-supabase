'use client';

import { FormEvent, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Bell, Bot, ChevronDown, Files, FolderOpen, Home, LogOut, Search, Settings, Star, UserRound } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { SetupNotice } from './SetupNotice';
import { ProfileSetup } from './ProfileSetup';
import { clearSupabaseLocalSession, supabase } from '@/lib/supabase/client';
import { isAbortLikeError, listNotifications } from '@/services/social';
import { useSessionStore } from '@/store/session';

const nav = [
  { to: '/', label: '首页', icon: Home },
  { to: '/files', label: '我的资料', icon: Files },
  { to: '/shared', label: '共享目录', icon: FolderOpen },
  { to: '/following', label: '我的关注', icon: Star },
  { to: '/notifications', label: '通知', icon: Bell },
  { to: '/ask', label: '资料问答', icon: Bot },
  { to: '/settings', label: '设置', icon: Settings },
];

export function Layout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { profile, user, setProfile, setSession } = useSessionStore();
  const [keyword, setKeyword] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const unreadRequestRef = useRef(0);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  const loadUnreadCount = useCallback(async () => {
    const requestId = ++unreadRequestRef.current;
    if (!user) {
      setUnreadCount(0);
      return;
    }
    try {
      const notifications = await listNotifications(supabase, user.id);
      if (requestId !== unreadRequestRef.current) return;
      setUnreadCount(notifications.filter((item) => !item.read_at).length);
    } catch (error) {
      if (isAbortLikeError(error)) return;
      throw error;
    }
  }, [user]);

  useEffect(() => {
    loadUnreadCount().catch(console.error);
    window.addEventListener('filebox-notification', loadUnreadCount);
    return () => window.removeEventListener('filebox-notification', loadUnreadCount);
  }, [loadUnreadCount]);

  useEffect(() => {
    if (!accountMenuOpen) return;

    function handlePointerDown(event: MouseEvent) {
      if (!accountMenuRef.current?.contains(event.target as Node)) {
        setAccountMenuOpen(false);
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setAccountMenuOpen(false);
    }

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [accountMenuOpen]);

  function search(e: FormEvent) {
    e.preventDefault();
    const value = keyword.trim().replace(/^@/, '');
    if (value) router.push(`/users/${value}`);
  }

  async function signOut() {
    setAccountMenuOpen(false);
    await supabase.auth.signOut();
    clearSupabaseLocalSession();
    setSession(null);
    setProfile(null);
    router.replace('/login');
  }

  return (
    <div className="min-h-screen bg-[#F7FBFA] text-slate-900">
      <aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-slate-100 bg-white/85 p-6 backdrop-blur lg:block">
        <BrandLogo />
        <nav className="mt-10 space-y-2">
          {nav.map((item) => {
            const isActive = item.to === '/' ? pathname === '/' : Boolean(pathname?.startsWith(item.to));
            return (
              <Link key={item.to} href={item.to} className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-bold transition ${isActive ? 'bg-emerald-50 text-emerald-700' : 'text-slate-600 hover:bg-slate-50'}`}>
                <item.icon className="h-5 w-5" />{item.label}
              </Link>
            );
          })}
        </nav>
        <div className="absolute bottom-6 left-6 right-6 rounded-3xl border border-slate-100 bg-white p-4 shadow-sm">
          <div className="text-sm font-bold">存储空间</div>
          <div className="mt-2 h-2 rounded-full bg-slate-100"><div className="h-2 w-1/3 rounded-full bg-emerald-500" /></div>
          <p className="mt-2 text-xs text-slate-500">由 Supabase Storage 托管</p>
        </div>
      </aside>
      <main className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-20 items-center justify-between border-b border-slate-100 bg-white/80 px-6 backdrop-blur">
          <form onSubmit={search} className="relative w-full max-w-2xl">
            <Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
            <input value={keyword} onChange={(e) => setKeyword(e.target.value)} className="w-full rounded-2xl border border-slate-200 bg-white px-12 py-3 outline-none transition focus:border-emerald-400" placeholder="搜索用户名，例如 alice" />
          </form>
          <div className="ml-4 flex items-center gap-3">
            <button onClick={() => router.push('/notifications')} className="relative rounded-2xl border border-slate-100 bg-white p-3 text-slate-600 shadow-sm">
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-emerald-500 px-1 text-[11px] font-black text-white">{unreadCount > 9 ? '9+' : unreadCount}</span>}
            </button>
            <div ref={accountMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((open) => !open)}
                className="flex items-center gap-2 rounded-2xl bg-slate-950 px-4 py-3 text-sm font-bold text-white"
              >
                <UserRound className="h-4 w-4" />
                <span>{profile?.username || '用户'}</span>
                <ChevronDown className={`h-4 w-4 transition ${accountMenuOpen ? 'rotate-180' : ''}`} />
              </button>
              {accountMenuOpen && (
                <div className="absolute right-0 top-[calc(100%+8px)] z-30 min-w-40 rounded-2xl border border-slate-100 bg-white p-2 shadow-xl">
                  <button
                    type="button"
                    onClick={signOut}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                  >
                    <LogOut className="h-4 w-4" />
                    退出登录
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <section className="mx-auto max-w-7xl p-6">
          <SetupNotice />
          {children}
        </section>
      </main>
      <ProfileSetup />
    </div>
  );
}
