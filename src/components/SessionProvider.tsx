'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase/client';
import { useSessionStore } from '@/store/session';
import type { Profile } from '@/types';

export function SessionProvider({
  initialUser,
  initialProfile,
  children,
}: {
  initialUser: User | null;
  initialProfile: Profile | null;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { setUser, setSession, setProfile, setLoading } = useSessionStore();

  // Seed store from server-fetched session data (runs before paint).
  useEffect(() => {
    setUser(initialUser);
    setProfile(initialProfile);
    setLoading(false);
  }, [initialUser, initialProfile, setUser, setProfile, setLoading]);

  const userId = initialUser?.id ?? null;

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession: Session | null) => {
      setSession(nextSession);
      if (!nextSession) {
        setProfile(null);
        router.replace('/login');
      } else {
        router.refresh();
      }
    });
    return () => {
      listener.subscription.unsubscribe();
    };
  }, [router, setSession, setProfile]);

  useEffect(() => {
    if (!userId) return;
    const notificationsChannel = supabase
      .channel(`notifications-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, () => {
        window.dispatchEvent(new CustomEvent('filebox-notification'));
      })
      .subscribe();
    const filesChannel = supabase
      .channel(`files-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'files', filter: `owner_id=eq.${userId}` }, () => {
        window.dispatchEvent(new CustomEvent('filebox-files-changed', { detail: { ownerId: userId } }));
      })
      .subscribe();
    const foldersChannel = supabase
      .channel(`shared-folders-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shared_folders', filter: `owner_id=eq.${userId}` }, () => {
        window.dispatchEvent(new CustomEvent('filebox-folders-changed', { detail: { ownerId: userId } }));
      })
      .subscribe();
    return () => {
      supabase.removeChannel(notificationsChannel);
      supabase.removeChannel(filesChannel);
      supabase.removeChannel(foldersChannel);
    };
  }, [userId]);

  return <>{children}</>;
}
