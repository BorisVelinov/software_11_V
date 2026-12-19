"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { RideMap } from "@/components/map/ride-map";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import { useRealtime } from "@/hooks/use-realtime";
import type { Schemas } from "@/lib/api-client";

import { TripCard } from "./trip-card";

type Trip = Schemas["Trip"];

/**
 * Предстоящите пътувания като списък в панела. Картата остава чиста: маршрутът и цената
 * се показват на нея едва когато пътуването е отворено (виж TripView).
 * Обновява се в реално време от Supabase; първоначално идва от сървъра.
 */
export function UpcomingBoard({ initial }: { initial: Trip[] }) {
  const t = useTranslations("home");
  const [since] = useState(() => Date.now());
  const live = useRealtime<Trip>("board", () => ({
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

  return (
    <section className="space-y-3">
      <RideMap overview />
      <h2 className="text-xl font-bold">{t("upcoming")}</h2>
      {trips.length ? (
        <div className="grid gap-3">
          {trips.map((trip) => (
            <TripCard key={trip.id} trip={trip} />
          ))}
        </div>
      ) : (
        <EmptyState
          title={t("empty")}
          action={
            <Button asChild>
              <Link href="/trips/new">{t("emptyAction")}</Link>
            </Button>
          }
        />
      )}
    </section>
  );
}
