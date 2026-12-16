"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";

import { supabase } from "@/lib/supabase/client";
import { fromRow } from "@/lib/supabase/rows";

/** id на влезлия потребител в Supabase; null, докато не е известен или не е влязъл. */
export function useSupabaseUid(): string | null {
  const [uid, setUid] = useState<string | null>(null);
  useEffect(() => {
    const client = supabase();
    if (!client) return;
    const { data } = client.auth.onAuthStateChange((_, session) => setUid(session?.user.id ?? null));
    return () => data.subscription.unsubscribe();
  }, []);
  return uid;
}

type Table = "trips" | "bookings" | "conversations" | "messages" | "notifications";

interface LiveQuery {
  /** Таблицата, чиито промени предизвикват презареждане. */
  table: Table;
  /** Филтър на Realtime, напр. `user_id=eq.<id>`. RLS така или иначе ограничава редовете. */
  filter?: string;
  load: (client: SupabaseClient) => PromiseLike<{ data: unknown[] | null; error: unknown }>;
}

/**
 * Прави името на всеки канал уникално. При повторено име Supabase връща вече отворения канал
 * и хвърля грешка, ако два компонента следят едно и също.
 */
let channelCount = 0;

/**
 * Зарежда редовете и ги презарежда при всяка промяна в таблицата (Supabase Realtime).
 * `key` трябва да се променя, когато заявката се променя; null = без абонамент.
 * Връща null, докато няма данни.
 */
export function useRealtime<T>(key: string | null, query: () => LiveQuery | null) {
  const [state, setState] = useState<{ key: string; items: T[] } | null>(null);

  useEffect(() => {
    const client = supabase();
    const spec = key ? query() : null;
    if (!client || !key || !spec) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const reload = async () => {
      const { data, error } = await spec.load(client);
      if (!active) return;
      if (error) return console.warn("realtime", error);
      const rows = (data ?? []) as Record<string, unknown>[];
      setState({ key, items: rows.map((row) => fromRow<T>(row)) });
    };

    const channel = client
      .channel(`live:${key}:${++channelCount}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: spec.table, filter: spec.filter },
        () => {
          clearTimeout(timer);
          timer = setTimeout(() => void reload(), 200);
        },
      )
      .subscribe();
    void reload();

    return () => {
      active = false;
      clearTimeout(timer);
      void client.removeChannel(channel);
    };
    // query се определя изцяло от key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return state && state.key === key ? state.items : null;
}
