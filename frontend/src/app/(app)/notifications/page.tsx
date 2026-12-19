"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { RequireMe } from "@/components/auth/require-me";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, SkeletonList } from "@/components/ui/misc";
import { useRealtime, useSupabaseUid } from "@/hooks/use-realtime";
import { api, type Schemas } from "@/lib/api-client";
import { formatDateTime, formatPrice } from "@/lib/format";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { cn } from "@/lib/utils";

type Notification = Schemas["Notification"];

function href({ type, payload }: Notification): string {
  if (type === "new_message") return `/messages?c=${encodeURIComponent(String(payload.conversationId))}`;
  if (type === "friend_requested" || type === "friend_accepted") return "/friends";
  if (type === "review_invite" || type === "booking_requested") return "/my-trips";
  return payload.tripId ? `/trips/${String(payload.tripId)}` : "/my-trips";
}

function List() {
  const t = useTranslations("notifications");
  const common = useTranslations("common");
  const uid = useSupabaseUid();
  const items = useRealtime<Notification>(uid && `notifications:${uid}`, () => ({
    table: "notifications",
    filter: `user_id=eq.${uid}`,
    load: (db) =>
      db
        .from("notifications")
        .select("*")
        .eq("user_id", uid)
        .order("created_at", { ascending: false })
        .limit(50),
  }));
  const readAll = useMutation({
    mutationFn: () => api("notifications/read-all", { method: "POST" }),
  });

  if (!isSupabaseConfigured) return <EmptyState title={common("configMissing")} />;
  if (items === null) return <SkeletonList />;
  if (!items.length) return <EmptyState title={t("empty")} />;

  return (
    <div className="space-y-2">
      <Button variant="outline" size="sm" onClick={() => readAll.mutate()} disabled={readAll.isPending}>
        {t("readAll")}
      </Button>
      <ul className="space-y-2">
        {items.map((item) => {
          const { payload } = item;
          return (
            <li key={item.id}>
              <Link
                href={href(item)}
                onClick={() => {
                  if (!item.read) void api(`notifications/${item.id}/read`, { method: "POST" });
                }}
              >
                <Card className="flex items-center gap-3 hover:bg-muted">
                  <div className="min-w-0 flex-1">
                    <p className={cn("text-sm", !item.read && "font-semibold")}>
                      {t(`types.${item.type}`, {
                        actor: String(payload.actorName ?? ""),
                        route: `${String(payload.originCity ?? "")} → ${String(payload.destinationCity ?? "")}`,
                        when: payload.departureAt ? formatDateTime(String(payload.departureAt)) : "",
                        price: formatPrice(Number(payload.priceCents ?? 0)),
                      })}
                    </p>
                    <p className="text-xs text-muted-foreground">{formatDateTime(item.createdAt)}</p>
                  </div>
                  {!item.read && (
                    <span className="relative size-2.5 shrink-0 rounded-full bg-[#d11a2a]">
                      <span className="sr-only">{t("unread")}</span>
                    </span>
                  )}
                </Card>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function NotificationsPage() {
  const t = useTranslations("notifications");
  return (
    <RequireMe>
      {() => (
        <div className="mx-auto max-w-2xl space-y-4">
          <h1 className="text-2xl font-bold">{t("title")}</h1>
          <List />
        </div>
      )}
    </RequireMe>
  );
}
