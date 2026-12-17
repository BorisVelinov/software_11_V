"use client";

import { CarFront, CircleUserRound, Map, MessageCircle, Plus, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";

import { useUnread } from "@/hooks/use-unread";

import { DockGlass } from "./dock-glass";
import { defaultDetent, sectionOf, useIsMobile, useShell, type Section } from "./shell-context";

/** Средната клетка е празна: над нея, на горния ръб, стои кръглият бутон за публикуване. */
const SLOTS: Record<Section, number> = { map: 0, trips: 1, new: 2, messages: 3, account: 4 };

function Count({ value }: { value: number }) {
  if (!value) return null;
  return (
    <span className="absolute -top-1.5 left-3.5 min-w-4.5 rounded-full bg-[#d11a2a] px-1 text-center text-[11px] leading-4.5 font-bold text-white">
      {value > 99 ? "99+" : value}
    </span>
  );
}

/** Основната навигация: долу на телефон, вертикално вдясно на десктоп (виж .dock). */
export function Dock() {
  const t = useTranslations("nav");
  const { path, detent, setDetent, collapsed, setCollapsed } = useShell();
  const mobile = useIsMobile();
  const unread = useUnread();
  const section = sectionOf(path);
  // На телефон панелите излизат отдолу: докато има отворен, бутонът се прибира в лентата.
  const sunk = mobile && detent !== "peek";

  // Повторно натискане на текущия раздел показва или прибира панела му.
  function toggle() {
    if (!mobile) return setCollapsed(!collapsed);
    const open = defaultDetent(path);
    setDetent(detent === "peek" ? (open === "peek" ? "half" : open) : "peek");
  }

  const item = (key: Section, href: string, label: string, Icon: LucideIcon, count = 0) => (
    <Link
      href={href}
      aria-current={section === key ? "page" : undefined}
      onClick={(event) => {
        if (path !== href || event.metaKey || event.ctrlKey) return;
        event.preventDefault();
        toggle();
      }}
      className="dock-link"
    >
      <span className="relative">
        <Icon aria-hidden className="size-6.5" strokeWidth={1.9} />
        <Count value={count} />
      </span>
      {label}
    </Link>
  );

  return (
    <nav
      aria-label={t("main")}
      data-detent={detent}
      data-sunk={sunk ? "" : undefined}
      className="dock"
    >
      <DockGlass sunk={sunk} />
      <div className="dock-items">
        <span
          aria-hidden
          className="dock-drop"
          style={{ "--slot": SLOTS[section], opacity: section === "new" ? 0 : 1 } as CSSProperties}
        />
        {item("map", "/", t("map"), Map)}
        {item("trips", "/my-trips", t("myTripsShort"), CarFront)}
        <span />
        {item("messages", "/messages", t("messagesShort"), MessageCircle, unread.messages)}
        {item("account", "/account", t("profile"), CircleUserRound, unread.notifications)}
      </div>
      <Link
        href="/trips/new"
        aria-label={t("publishTrip")}
        title={t("publishTrip")}
        aria-current={section === "new" ? "page" : undefined}
        className="dock-fab"
      >
        <Plus aria-hidden className="size-9" strokeWidth={2.4} />
      </Link>
    </nav>
  );
}
