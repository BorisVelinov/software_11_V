"use client";

import {
  Bell,
  ChevronRight,
  LogOut,
  Settings2,
  ShieldCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";

import { useFriends } from "@/components/friends/use-friends";
import { Button } from "@/components/ui/button";
import { Avatar, Card, Skeleton } from "@/components/ui/misc";
import { useMe, useSignOut } from "@/hooks/use-me";
import { useUnread } from "@/hooks/use-unread";
import { cn } from "@/lib/utils";

const THEMES = ["system", "light", "dark"] as const;
const INFO = [
  ["/how-it-works", "howItWorks"],
  ["/safety", "safety"],
  ["/terms", "terms"],
  ["/privacy", "privacy"],
  ["/contacts", "contacts"],
] as const;

const rowClass =
  "flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left font-medium hover:bg-muted [&>svg]:size-5 [&>svg]:shrink-0";
const listClass = "divide-y overflow-hidden p-0";

interface RowProps {
  href: string;
  label: string;
  icon?: LucideIcon;
  count?: number;
}

function Row({ href, label, icon: Icon, count }: RowProps) {
  return (
    <Link href={href} className={rowClass}>
      {Icon && <Icon aria-hidden className="text-primary" />}
      <span className="flex-1">{label}</span>
      {count ? (
        <span className="min-w-6 rounded-full bg-[#d11a2a] px-1.5 text-center text-sm font-bold text-white">
          {count}
        </span>
      ) : null}
      <ChevronRight aria-hidden className="text-muted-foreground" />
    </Link>
  );
}

function ThemePicker() {
  const t = useTranslations("account");
  const { theme, setTheme } = useTheme();
  // Темата е известна само в браузъра.
  const mounted = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold">{t("theme")}</h2>
      <div
        role="group"
        aria-label={t("theme")}
        className="grid grid-cols-3 gap-1 rounded-full bg-muted p-1"
      >
        {THEMES.map((key) => {
          const selected = mounted && theme === key;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={selected}
              onClick={() => setTheme(key)}
              className={cn("h-10 rounded-full font-medium", selected && "bg-card shadow-sm")}
            >
              {t(`themes.${key}`)}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** Разделът „Профил“: вход, известия, настройки и информационните страници. */
export function AccountView() {
  const t = useTranslations("account");
  const nav = useTranslations("nav");
  const info = useTranslations("footer");
  const { data: me, isPending } = useMe();
  const signOut = useSignOut();
  const unread = useUnread();
  const friends = useFriends();

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">{nav("profile")}</h1>

      {isPending ? (
        <Skeleton className="h-24" />
      ) : me ? (
        <>
          <Link href={`/u/${me.id}`} className="block rounded-2xl">
            <Card className="flex items-center gap-4 hover:bg-muted">
              <Avatar src={me.photoURL} name={me.displayName || "?"} size={60} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xl font-bold">{me.displayName}</span>
                <span className="text-muted-foreground">{t("viewProfile")}</span>
              </span>
              <ChevronRight aria-hidden className="size-5 text-muted-foreground" />
            </Card>
          </Link>
          <Card className={listClass}>
            <Row
              href="/notifications"
              label={nav("notifications")}
              icon={Bell}
              count={unread.notifications}
            />
            <Row
              href="/friends"
              label={t("friends")}
              icon={Users}
              count={friends.data?.incoming.length}
            />
            <Row href="/profile/edit" label={t("edit")} icon={Settings2} />
            {me.isAdmin && <Row href="/admin" label={nav("admin")} icon={ShieldCheck} />}
          </Card>
        </>
      ) : (
        <Card className="space-y-3">
          <p>{t("guest")}</p>
          <Button asChild size="lg" className="w-full">
            <Link href="/login">{nav("login")}</Link>
          </Button>
        </Card>
      )}

      <ThemePicker />

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">{t("info")}</h2>
        <Card className={listClass}>
          {INFO.map(([href, key]) => (
            <Row key={href} href={href} label={info(key)} />
          ))}
        </Card>
      </section>

      {me && (
        <Card className={listClass}>
          <button type="button" onClick={signOut} className={cn(rowClass, "text-destructive")}>
            <LogOut aria-hidden />
            {nav("logout")}
          </button>
        </Card>
      )}
    </div>
  );
}
