import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getProcessingSettings } from '@/services/indexing';
import { ProtectedShell } from '@/components/ProtectedShell';
import { SettingsClient } from './SettingsClient';

export default async function SettingsPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let initialAutoEnqueue = true;
  if (user) {
    const settings = await getProcessingSettings(supabase, user.id).catch(() => null);
    if (settings) initialAutoEnqueue = settings.auto_enqueue_enabled;
  }

  return (
    <ProtectedShell>
      <SettingsClient initialAutoEnqueue={initialAutoEnqueue} />
    </ProtectedShell>
  );
}
