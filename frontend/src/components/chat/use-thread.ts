"use client";

import { useState } from "react";

import { useRealtime } from "@/hooks/use-realtime";
import type { Schemas } from "@/lib/api-client";
import { supabase } from "@/lib/supabase/client";
import { fromRow } from "@/lib/supabase/rows";

type Message = Schemas["Message"];

const PAGE = 50;

/** Слива съобщенията по id (новите версии печелят) и ги подрежда от най-старото. */
export function mergeMessages(known: Message[], incoming: Message[]): Message[] {
  const byId = new Map(known.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort(
    (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id),
  );
}

/**
 * Цялата история на разговор: последните съобщения идват в реално време, по-старите се
 * дозареждат на страници. Вече заредените остават, когато дойдат нови.
 */
export function useThread(conversationId: string) {
  const latest = useRealtime<Message>(`messages:${conversationId}`, () => ({
    table: "messages",
    filter: `conversation_id=eq.${conversationId}`,
    load: (db) =>
      db
        .from("messages")
        .select("*")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: false })
        .limit(PAGE),
  }));
  const [state, setState] = useState<{ source: Message[] | null; messages: Message[]; more: boolean }>(
    { source: null, messages: [], more: false },
  );
  const [loading, setLoading] = useState(false);

  if (latest && latest !== state.source) {
    setState({
      source: latest,
      messages: mergeMessages(state.messages, latest),
      // Само първото зареждане показва дали има по-стари; после го решава loadOlder.
      more: state.source ? state.more : latest.length === PAGE,
    });
  }

  async function loadOlder() {
    const oldest = state.messages[0];
    const db = supabase();
    if (!oldest || !db || loading) return;
    setLoading(true);
    // lte, защото две съобщения може да са от един и същи миг; повторенията се сливат.
    const { data, error } = await db
      .from("messages")
      .select("*")
      .eq("conversation_id", conversationId)
      .lte("created_at", oldest.createdAt)
      .order("created_at", { ascending: false })
      .limit(PAGE);
    setLoading(false);
    if (error) throw error;
    const older = (data as Record<string, unknown>[]).map((row) => fromRow<Message>(row));
    setState((current) => ({
      ...current,
      messages: mergeMessages(older, current.messages),
      more: older.length === PAGE,
    }));
  }

  return { messages: state.source ? state.messages : null, more: state.more, loading, loadOlder };
}
