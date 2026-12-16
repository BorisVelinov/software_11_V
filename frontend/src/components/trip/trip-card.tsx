"use client";

import { Cigarette, CigaretteOff, Dog, Music, Users, Zap } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { Avatar, Badge, Card, Stars } from "@/components/ui/misc";
import type { Schemas } from "@/lib/api-client";
import { formatDate, formatPrice, formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";

type Trip = Schemas["Trip"];

export function PreferenceIcons({ trip }: { trip: Trip }) {
  const t = useTranslations("trip");
  const preferences = trip.preferences;
  const items = [
    preferences?.smoking
      ? { icon: Cigarette, label: t("smokingYes") }
      : { icon: CigaretteOff, label: t("smokingNo") },
    preferences?.pets ? { icon: Dog, label: t("petsYes") } : null,
    preferences?.music ? { icon: Music, label: t("musicYes") } : null,
    preferences?.maxTwoBack ? { icon: Users, label: t("maxTwoBack") } : null,
    trip.bookingMode === "instant" ? { icon: Zap, label: t("instant") } : null,
  ];
  return (
    <span className="flex gap-2 text-muted-foreground">
      {items.map(
        (item) =>
          item && (
            <span key={item.label} title={item.label} role="img" aria-label={item.label}>
              <item.icon aria-hidden className="size-4" />
            </span>
          ),
      )}
    </span>
  );
}

interface Props {
  trip: Trip;
  href?: string;
  /** Данни за участъка на пътника (от търсенето). */
  segment?: Schemas["SearchResult"];
  active?: boolean;
  onHover?: () => void;
}

export function TripCard({ trip, href, segment, active, onHover }: Props) {
  const t = useTranslations("search");
  const common = useTranslations("common");
  const tripT = useTranslations("trip");
  const from = trip.stops[segment?.fromStopIndex ?? 0];
  const to = trip.stops[segment?.toStopIndex ?? trip.stops.length - 1];
  const price = segment?.priceCents ?? trip.segmentPrices[`0-${trip.stops.length - 1}`] ?? 0;
  const seats = segment?.seatsAvailable ?? Math.min(...Object.values(trip.segmentSeats));
  const pickup = segment?.pickupAt ?? trip.departureAt;
  const dropoff = segment?.dropoffAt ?? trip.arrivalAt;
  const driver = trip.driverSnapshot;

  return (
    <Link
      href={href ?? `/trips/${trip.id}`}
      className="block rounded-2xl"
      onFocus={onHover}
      onMouseEnter={onHover}
    >
      <Card
        className={cn(
          "space-y-3 transition-shadow hover:ring-2 hover:ring-primary",
          active && "ring-2 ring-primary",
        )}
      >
        {/* Като ред от табло на гара: часовете са най-едри, а между тях е пътят. */}
        <div className="flex items-center gap-3">
          <div className="flex flex-1 items-center gap-2 font-condensed text-3xl leading-none font-bold tabular-nums">
            <span>{formatTime(pickup)}</span>
            <span aria-hidden className="flex flex-1 items-center text-primary">
              <span className="size-2.5 rounded-full border-2 border-current" />
              <span className="h-0.5 flex-1 bg-current" />
              <span className="size-2.5 rounded-full bg-current" />
            </span>
            <span>{formatTime(dropoff)}</span>
          </div>
          <span className="sign px-3 py-2 font-condensed text-xl leading-none font-bold">
            {formatPrice(price)}
          </span>
        </div>
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-lg leading-snug font-semibold">
              {from?.city} → {to?.city}
            </p>
            <p className="text-sm text-muted-foreground">{formatDate(pickup)}</p>
          </div>
          <p className="text-sm whitespace-nowrap text-muted-foreground">
            {common("seats", { count: seats })}
          </p>
        </div>
        {segment?.passThrough && (
          <div className="flex flex-wrap gap-2 text-xs">
            <Badge tone="primary">{t("passThrough")}</Badge>
            <span className="text-muted-foreground">
              {trip.originCity} → {trip.destinationCity} ·{" "}
              {t("detour", { km: segment.pickupDetourKm })}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between gap-2 border-t pt-2">
          <div className="flex min-w-0 items-center gap-2">
            <Avatar src={driver.photoURL} name={driver.name} size={32} />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{driver.name}</p>
              {driver.ratingCount ? (
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Stars value={driver.rating} />({driver.ratingCount})
                </p>
              ) : null}
            </div>
          </div>
          <PreferenceIcons trip={trip} />
        </div>
        {(trip.status === "cancelled" || trip.status === "completed") && (
          <Badge tone="destructive">
            {tripT(trip.status === "cancelled" ? "cancelled" : "completed")}
          </Badge>
        )}
      </Card>
    </Link>
  );
}
