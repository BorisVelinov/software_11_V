"use client";

import { Bell, CarFront, MessageSquare, Moon, PlusCircle, Search, Sun, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";

import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/misc";
import { appConfig } from "@/config/app";
import { useMe, useSignOut } from "@/hooks/use-me";
import { useRealtime, useSupabaseUid } from "@/hooks/use-realtime";
import type { Schemas } from "@/lib/api-client";
import { cn } from "@/lib/utils";

function useUnread() {
  const uid = useSupabaseUid();
  const conversations = useRealtime<Schemas["Conversation"]>(uid && `nav-conv:${uid}`, () => ({
    table: "conversations",
    load: (db) =>
      db
        .from("conversations")
        .select("*")
        .contains("participant_ids", [uid])
        .order("last_message_at", { ascending: false })
        .limit(50),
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

function Count({ value }: { value: number }) {
  if (!value) return null;
  return (
    <span className="absolute -top-1 -right-1 min-w-4 rounded-full bg-destructive px-1 text-center text-[10px] leading-4 font-bold text-destructive-foreground">
      {value > 99 ? "99+" : value}
    </span>
  );
}

export function Header() {
  const t = useTranslations("nav");
  const common = useTranslations("common");
  const path = usePathname();
  const { data: me } = useMe();
  const signOut = useSignOut();
  const { resolvedTheme, setTheme } = useTheme();
  const unread = useUnread();

  const items = [
    { href: "/search", label: t("search"), icon: Search, count: 0 },
    { href: "/trips/new", label: t("publish"), icon: PlusCircle, count: 0 },
    { href: "/my-trips", label: t("myTrips"), shortLabel: t("myTripsShort"), icon: CarFront, count: 0 },
    { href: "/messages", label: t("messages"), icon: MessageSquare, count: unread.messages },
    { href: "/profile/edit", label: t("profile"), icon: User, count: 0 },
  ];

  return (
    <>
      <header className="sticky top-0 z-40 border-b bg-card/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4">
          <Link href="/" className="mr-2 text-xl font-bold text-primary">
            {appConfig.name}
          </Link>
          <nav aria-label={t("main")} className="hidden flex-1 gap-1 md:flex">
            {items.slice(0, 4).map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "relative rounded-lg px-3 py-2 text-sm font-medium hover:bg-muted",
                  path.startsWith(item.href) && "bg-muted",
                )}
              >
                {item.label}
                <Count value={item.count} />
              </Link>
            ))}
            {me?.isAdmin && (
              <Link href="/admin" className="rounded-lg px-3 py-2 text-sm font-medium hover:bg-muted">
                {t("admin")}
              </Link>
            )}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              aria-label={common("toggleTheme")}
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
            >
              <Sun className="hidden dark:block" />
              <Moon className="dark:hidden" />
            </Button>
            {me ? (
              <>
                <Button asChild variant="ghost" size="icon" className="relative">
                  <Link href="/notifications" aria-label={t("notifications")}>
                    <Bell />
                    <Count value={unread.notifications} />
                  </Link>
                </Button>
                <Link href={`/u/${me.id}`} aria-label={t("profile")} className="rounded-full">
                  <Avatar src={me.photoURL} name={me.displayName || "?"} size={32} />
                </Link>
                <Button variant="ghost" size="sm" className="hidden md:inline-flex" onClick={signOut}>
                  {t("logout")}
                </Button>
              </>
            ) : (
              <Button asChild size="sm">
                <Link href="/login">{t("login")}</Link>
              </Button>
            )}
          </div>
        </div>
      </header>

      <nav
        aria-label={t("main")}
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {items.map(({ href, label, shortLabel, icon: Icon, count }) => (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex flex-col items-center gap-0.5 py-2 text-[10px] font-medium",
              path.startsWith(href) ? "text-primary" : "text-muted-foreground",
            )}
          >
            <span className="relative">
              <Icon className="size-5" />
              <Count value={count} />
            </span>
            <span className="max-w-full truncate px-0.5">{shortLabel ?? label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
