const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
const supabaseAnonKey = (
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ""
).trim();

function isValidSupabaseUrl(value: string) {
  if (
    !value ||
    value.includes("your-project") ||
    value.includes("example.supabase")
  )
    return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" ||
      url.hostname === "localhost" ||
      url.hostname === "127.0.0.1"
    );
  } catch {
    return false;
  }
}

function isValidAnonKey(value: string) {
  return Boolean(
    value && value !== "your-supabase-anon-key" && value !== "missing-anon-key",
  );
}

export const SUPABASE_URL = supabaseUrl;
export const SUPABASE_ANON_KEY = supabaseAnonKey;

export const SUPABASE_URL_FALLBACK =
  supabaseUrl || "https://example.supabase.co";
export const SUPABASE_ANON_KEY_FALLBACK = supabaseAnonKey || "missing-anon-key";

export const supabaseConfigError = !isValidSupabaseUrl(supabaseUrl)
  ? "请配置有效的 NEXT_PUBLIC_SUPABASE_URL"
  : !isValidAnonKey(supabaseAnonKey)
    ? "请配置有效的 NEXT_PUBLIC_SUPABASE_ANON_KEY"
    : "";

export const isSupabaseConfigured = !supabaseConfigError;

export function getSupabaseUrl() {
  return supabaseUrl;
}
