"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { RideMap, type MapPin } from "@/components/map/ride-map";
import { useShell } from "@/components/shell/shell-context";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import { useRealtime } from "@/hooks/use-realtime";
import type { Schemas } from "@/lib/api-client";
import { formatPriceShort } from "@/lib/format";

import { TripCard } from "./trip-card";

type Trip = Schemas["Trip"];

const fullPrice = (trip: Trip) => trip.segmentPrices[`0-${trip.stops.length - 1}`] ?? 0;

/**
 * Предстоящите пътувания: табели с цени на картата и списък в панела. Маршрут се чертае
 * само за посоченото в списъка пътуване или за избраната от табела дестинация.
 * Обновява се в реално време от Supabase; първоначално идва от сървъра.
 */
export function UpcomingBoard({ initial }: { initial: Trip[] }) {
  const t = useTranslations("home");
  const router = useRouter();
  const { setDetent, setCollapsed } = useShell();
  const [since] = useState(() => Date.now());
  const [destination, setDestination] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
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

  const groups = new Map<string, Trip[]>();
  for (const trip of trips) {
    groups.set(trip.destinationCity, [...(groups.get(trip.destinationCity) ?? []), trip]);
  }
  const pins: MapPin[] = [...groups].map(([city, group]) => {
    const { lat, lng } = group[0]!.stops.at(-1)!;
    const price = formatPriceShort(Math.min(...group.map(fullPrice)));
    return {
      lat,
      lng,
      title: city,
      text: group.length > 1 ? t("fromPrice", { price }) : price,
      onSelect: () => {
        if (group.length === 1) return router.push(`/trips/${group[0]!.id}`);
        setDestination(city);
        setDetent("half");
        setCollapsed(false);
      },
    };
  });
  const filter = destination && groups.has(destination) ? destination : null;
  const shown = filter ? groups.get(filter)! : trips;
  const drawn = filter ? shown : trips.filter((trip) => trip.id === hovered);

  return (
    <section className="space-y-3">
      <RideMap
        overview
        routes={drawn.map((trip) => trip.routeGeometry)}
        active={drawn.findIndex((trip) => trip.id === hovered)}
        pins={pins}
        onRouteSelect={(index) => router.push(`/trips/${drawn[index]!.id}`)}
      />
      <div className="flex min-h-9 items-center justify-between gap-2">
        <h2 className="text-xl font-bold">
          {filter ? t("toCity", { city: filter }) : t("upcoming")}
        </h2>
        {filter && (
          <Button variant="outline" size="sm" onClick={() => setDestination(null)}>
            <X />
            {t("showAll")}
          </Button>
        )}
      </div>
      {trips.length ? (
        <div
          className="grid gap-3"
          onMouseLeave={() => setHovered(null)}
          onBlur={() => setHovered(null)}
        >
          {shown.map((trip) => (
            <TripCard key={trip.id} trip={trip} onHover={() => setHovered(trip.id)} />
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
