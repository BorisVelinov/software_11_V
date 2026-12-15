import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { isSupabaseConfigured, supabaseKey, supabaseUrl } from "./config";

/** Сесията от бисквитките; при изтекъл токен го подновява и записва новите бисквитки. */
export async function serverSupabase() {
  const store = await cookies();
  return createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (items) => {
        try {
          for (const { name, value, options } of items) store.set(name, value, options);
        } catch {
          // Server Component не може да пише бисквитки; proxy.ts и route handler-ът могат.
        }
      },
    },
  });
}

/** Access token за бекенда или null, ако потребителят не е влязъл. */
export async function accessToken(): Promise<string | null> {
  if (!isSupabaseConfigured) return null;
  const { data } = await (await serverSupabase()).auth.getSession();
  return data.session?.access_token ?? null;
}
