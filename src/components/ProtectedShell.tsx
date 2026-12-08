import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getProfile } from "@/services/profiles";
import { SessionProvider } from "@/components/SessionProvider";
import { Layout } from "@/components/Layout";

export async function ProtectedShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const profile = await getProfile(supabase, user.id);
  return (
    <SessionProvider initialUser={user} initialProfile={profile}>
      <Layout>{children}</Layout>
    </SessionProvider>
  );
}
