import { createBrowserClient } from "@supabase/ssr";
import {
  SUPABASE_ANON_KEY_FALLBACK,
  SUPABASE_URL,
  SUPABASE_URL_FALLBACK,
} from "./config";

let browserClient: ReturnType<typeof createBrowserClient> | null = null;

export function createBrowserSupabaseClient() {
  if (browserClient) return browserClient;
  browserClient = createBrowserClient(
    SUPABASE_URL_FALLBACK,
    SUPABASE_ANON_KEY_FALLBACK,
  );
  return browserClient;
}

export const supabase = createBrowserSupabaseClient();

export function clearSupabaseLocalSession() {
  if (typeof window === "undefined") return;

  try {
    const host = new URL(SUPABASE_URL || "https://example.supabase.co")
      .hostname;
    const projectRef = host.split(".")[0];
    const authStorageKey = `sb-${projectRef}-auth-token`;
    window.localStorage.removeItem(authStorageKey);
    window.sessionStorage.removeItem(authStorageKey);
  } catch {
    // Fall through to the prefix cleanup below.
  }

  for (const storage of [window.localStorage, window.sessionStorage]) {
    for (const key of Object.keys(storage)) {
      if (key.startsWith("sb-") && key.endsWith("-auth-token")) {
        storage.removeItem(key);
      }
    }
  }
}
