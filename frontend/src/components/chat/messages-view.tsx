"use client";

import { useMutation } from "@tanstack/react-query";
import { ArrowLeft, Check, CheckCheck, Send, Users } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Avatar, Badge, Card, EmptyState, SkeletonList } from "@/components/ui/misc";
import { useRealtime, useSupabaseUid } from "@/hooks/use-realtime";
import { api, type Schemas } from "@/lib/api-client";
import { formatDateTime, formatTime } from "@/lib/format";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { cn } from "@/lib/utils";

type Conversation = Schemas["Conversation"];
type Message = Schemas["Message"];

function other(conversation: Conversation, uid: string) {
  const id = conversation.participantIds.find((item) => item !== uid);
  return id ? conversation.participants[id] : undefined;
}

function Thread({ conversation, uid }: { conversation: Conversation; uid: string }) {
  const t = useTranslations("messages");
  const [text, setText] = useState("");
  const bottom = useRef<HTMLDivElement>(null);
  const latest = useRealtime<Message>(`messages:${conversation.id}`, () => ({
    table: "messages",
    filter: `conversation_id=eq.${conversation.id}`,
    load: (db) =>
      db
        .from("messages")
        .select("*")
        .eq("conversation_id", conversation.id)
        .order("created_at", { ascending: false })
        .limit(200),
  }));
  const messages = latest && [...latest].reverse();
  const send = useMutation({
    mutationFn: (value: string) =>
      api(`conversations/${conversation.id}/messages`, { method: "POST", body: { text: value } }),
    onError: (_, value) => setText((current) => current || value),
  });

  const unread = conversation.unread?.[uid] ?? 0;
  useEffect(() => {
    if (unread > 0) void api(`conversations/${conversation.id}/read`, { method: "POST" });
  }, [conversation.id, unread]);

  const count = messages?.length ?? 0;
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [count]);

  const title =
    conversation.type === "group" ? t("group") : (other(conversation, uid)?.name ?? "");

  return (
    <Card className="flex h-[max(20rem,calc(100dvh-16.5rem))] md:h-[calc(100dvh-8.5rem)] flex-col gap-3">
      <div className="flex items-center gap-2 border-b pb-2">
        <Button asChild variant="ghost" size="icon" className="@2xl:hidden">
          <Link href="/messages" aria-label={t("title")}>
            <ArrowLeft />
          </Link>
        </Button>
        <div className="min-w-0">
          <p className="truncate font-semibold">{title}</p>
          <Link href={`/trips/${conversation.tripId}`} className="text-xs text-primary underline">
            {conversation.title}
          </Link>
        </div>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto" aria-live="polite">
        {messages === null && <SkeletonList count={2} />}
        {messages?.map((message) => {
          const own = message.senderId === uid;
          const read = message.readBy.some((id) => id !== message.senderId);
          return (
            <div key={message.id} className={cn("flex", own && "justify-end")}>
              <div
                className={cn(
                  "max-w-[80%] rounded-2xl px-3 py-2 text-sm",
                  own ? "bg-primary text-primary-foreground" : "bg-muted",
                )}
              >
                {!own && conversation.type === "group" && (
                  <p className="text-xs font-semibold">
                    {conversation.participants[message.senderId]?.name}
                  </p>
                )}
                <p className="break-words whitespace-pre-wrap">{message.text}</p>
                <p className="flex items-center justify-end gap-1 text-[10px] opacity-75">
                  {formatTime(message.createdAt)}
                  {own &&
                    (read ? (
                      <CheckCheck className="size-3" aria-label={t("read")} />
                    ) : (
                      <Check className="size-3" aria-hidden />
                    ))}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={bottom} />
      </div>

      {conversation.type === "direct" && (
        <p className="text-xs text-muted-foreground">{t("masked")}</p>
      )}
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const value = text.trim();
          if (!value) return;
          setText("");
          send.mutate(value);
        }}
      >
        <Input
          aria-label={t("placeholder")}
          placeholder={t("placeholder")}
          maxLength={2000}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <Button type="submit" size="icon" aria-label={t("send")} disabled={send.isPending}>
          <Send />
        </Button>
      </form>
    </Card>
  );
}

export function MessagesView() {
  const t = useTranslations("messages");
  const common = useTranslations("common");
  const router = useRouter();
  const selected = useSearchParams().get("c");
  const uid = useSupabaseUid();
  const conversations = useRealtime<Conversation>(uid && `conversations:${uid}`, () => ({
    table: "conversations",
    load: (db) =>
      db
        .from("conversations")
        .select("*")
        .contains("participant_ids", [uid])
        .order("last_message_at", { ascending: false })
        .limit(50),
  }));

  if (!isSupabaseConfigured) return <EmptyState title={common("configMissing")} />;
  if (!uid || conversations === null) return <SkeletonList />;
  if (!conversations.length) return <EmptyState title={t("empty")} text={t("emptyHint")} />;

  const active = conversations.find((item) => item.id === selected);

  return (
    <div className="grid gap-4 @2xl:grid-cols-[18rem_1fr]">
      <ul className={cn("space-y-2", active && "hidden @2xl:block")}>
        {conversations.map((conversation) => {
          const person = other(conversation, uid);
          const unread = conversation.unread?.[uid] ?? 0;
          return (
            <li key={conversation.id}>
              <button
                type="button"
                aria-current={conversation.id === selected}
                onClick={() => router.push(`/messages?c=${encodeURIComponent(conversation.id)}`)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl border bg-card p-3 text-left",
                  conversation.id === selected && "border-primary",
                )}
              >
                {conversation.type === "group" ? (
                  <Users aria-hidden className="size-9 shrink-0 text-primary" />
                ) : (
                  <Avatar src={person?.photoURL} name={person?.name || "?"} size={36} />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">
                    {conversation.type === "group" ? t("group") : person?.name}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {conversation.title} · {formatDateTime(conversation.lastMessageAt)}
                  </span>
                  <span className="block truncate text-xs">{conversation.lastMessage}</span>
                </span>
                {unread > 0 && (
                  <Badge tone="primary" aria-label={t("unread", { count: unread })}>
                    {unread}
                  </Badge>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {active ? (
        <Thread key={active.id} conversation={active} uid={uid} />
      ) : (
        <div className="hidden @2xl:block">
          <EmptyState title={t("select")} />
        </div>
      )}
    </div>
  );
}
