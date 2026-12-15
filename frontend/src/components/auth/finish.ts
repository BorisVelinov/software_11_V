"use client";

import type { QueryClient } from "@tanstack/react-query";
import type { useRouter } from "next/navigation";

import { api, type Schemas } from "@/lib/api-client";
import { safeNext } from "@/lib/utils";

/** След вход: създава профила при първо влизане и пренасочва (към onboarding, ако трябва). */
export async function finishLogin(
  router: ReturnType<typeof useRouter>,
  client: QueryClient,
  next: string | null,
) {
  const me = await api<Schemas["Me"]>("me");
  client.setQueryData(["me"], me);
  const target = safeNext(next);
  router.replace(me.onboarded ? target : `/onboarding?next=${encodeURIComponent(target)}`);
  router.refresh();
}

/** Адрес, към който Supabase връща след Google, потвърждение на имейл или нова парола. */
export function callbackUrl(next: string): string {
  return `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
}
