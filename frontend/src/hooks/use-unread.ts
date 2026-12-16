"use client";

import { useRealtime, useSupabaseUid } from "@/hooks/use-realtime";
import type { Schemas } from "@/lib/api-client";

/** Брой непрочетени съобщения и известия, в реално време. */
export function useUnread() {
  const uid = useSupabaseUid();
  const conversations = useRealtime<Schemas["Conversation"]>(uid && `nav-conv:${uid}`, () => ({
    table: "conversations",
    load: (db) =>
      db
        .from("conversations")
        .select("*")
        .contains("participant_ids", [uid])
        .order("last_message_at", { ascending: false })
        .limit(500),
  }));
  const notifications = useRealtime<Schemas["Notification"]>(uid && `nav-notif:${uid}`, () => ({
    table: "notifications",
    filter: `user_id=eq.${uid}`,
    load: (db) =>
      db.from("notifications").select("*").eq("user_id", uid).eq("read", false).limit(50),
  }));
  return {
    messages: conversations?.reduce((sum, c) => sum + (uid ? (c.unread?.[uid] ?? 0) : 0), 0) ?? 0,
    notifications: notifications?.length ?? 0,
  };
}
