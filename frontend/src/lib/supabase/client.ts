import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

import { isSupabaseConfigured, supabaseKey, supabaseUrl } from "./config";

/**
 * Supabase в браузъра: вход, четене в реално време и качване на снимки.
 * Сесията се пази в бисквитки, за да я вижда и proxy-то към бекенда.
 */
export function supabase(): SupabaseClient | null {
  if (typeof window === "undefined" || !isSupabaseConfigured) return null;
  return createBrowserClient(supabaseUrl, supabaseKey);
}
