"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import { useRealtime } from "@/hooks/use-realtime";
import type { Schemas } from "@/lib/api-client";

import { TripCard } from "./trip-card";

/** Таблото се обновява в реално време от Supabase; първоначално идва от сървъра. */
export function UpcomingBoard({ initial }: { initial: Schemas["Trip"][] }) {
  const t = useTranslations("home");
  const [since] = useState(() => Date.now());
  const live = useRealtime<Schemas["Trip"]>("board", () => ({
    table: "trips",
    load: (db) =>
      db
        .from("trips")
        .select("*")
        .eq("status", "active")
        .eq("hidden", false)
        .gt("departure_at", new Date(since).toISOString())
        .order("departure_at")
        .limit(12),
  }));
  const trips = live ?? initial;

  if (!trips.length) {
    return (
      <EmptyState
        title={t("empty")}
        action={
          <Button asChild>
            <Link href="/trips/new">{t("emptyAction")}</Link>
          </Button>
        }
      />
    );
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {trips.map((trip) => (
        <TripCard key={trip.id} trip={trip} />
      ))}
    </div>
  );
}
