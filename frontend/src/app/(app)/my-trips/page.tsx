"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";

import { RequireMe } from "@/components/auth/require-me";
import { BookingStatusBadge, PassengerBookingActions } from "@/components/booking/booking-actions";
import { DriverTripCard } from "@/components/booking/driver-trip-card";
import { PendingReviews } from "@/components/booking/pending-reviews";
import { useOpenChat } from "@/components/chat/use-open-chat";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, SkeletonList } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/overlay";
import { api, type Schemas } from "@/lib/api-client";
import { formatDateTime, formatPrice } from "@/lib/format";

type MyTrips = Schemas["MyTrips"];

function isUpcoming(trip: Schemas["Trip"]): boolean {
  return (
    (trip.status === "active" || trip.status === "full") && new Date(trip.arrivalAt) > new Date()
  );
}

function PassengerCard({ booking, trip }: Schemas["BookingWithTrip"]) {
  const t = useTranslations("myTrips");
  const common = useTranslations("common");
  const tripT = useTranslations("trip");
  const openChat = useOpenChat();
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link href={`/trips/${trip.id}`} className="font-semibold hover:underline">
            {trip.stops[booking.fromStopIndex]?.city} → {trip.stops[booking.toStopIndex]?.city}
          </Link>
          <p className="text-sm text-muted-foreground">
            {formatDateTime(trip.departureAt)} · {trip.driverSnapshot.name} ·{" "}
            {common("seats", { count: booking.seats })} · {formatPrice(booking.priceCents)}
          </p>
        </div>
        <BookingStatusBadge booking={booking} />
      </div>
      <PassengerBookingActions booking={booking} />
      <div className="flex flex-wrap gap-2 border-t pt-3">
        <Button size="sm" variant="ghost" onClick={() => openChat.mutate({ tripId: trip.id })}>
          {tripT("message")}
        </Button>
        {booking.status === "accepted" && (
          <Button size="sm" variant="ghost" onClick={() => openChat.mutate({ tripId: trip.id, type: "group" })}>
            {t("groupChat")}
          </Button>
        )}
      </div>
    </Card>
  );
}

function TimeTabs<T>({
  items,
  upcoming,
  empty,
  render,
}: {
  items: T[];
  upcoming: (item: T) => boolean;
  empty: ReactNode;
  render: (item: T) => ReactNode;
}) {
  const t = useTranslations("myTrips");
  const [now, later] = [items.filter(upcoming).reverse(), items.filter((i) => !upcoming(i))];
  return (
    <Tabs defaultValue="upcoming" className="space-y-3">
      <TabsList>
        <TabsTrigger value="upcoming">
          {t("upcoming")} ({now.length})
        </TabsTrigger>
        <TabsTrigger value="past">
          {t("past")} ({later.length})
        </TabsTrigger>
      </TabsList>
      {(
        [
          ["upcoming", now],
          ["past", later],
        ] as const
      ).map(([key, list]) => (
        <TabsContent key={key} value={key} className="space-y-3">
          {list.length ? list.map(render) : empty}
        </TabsContent>
      ))}
    </Tabs>
  );
}

function Content() {
  const t = useTranslations("myTrips");
  const [role, setRole] = useState("driver");
  const { data, isPending, error } = useQuery({
    queryKey: ["my-trips"],
    queryFn: () => api<MyTrips>("my-trips"),
    refetchInterval: 30_000,
  });

  if (isPending) return <SkeletonList />;
  if (error) return <EmptyState title={error.message} />;

  const action = (href: string, label: string) => (
    <Button asChild>
      <Link href={href}>{label}</Link>
    </Button>
  );

  return (
    <Tabs value={role} onValueChange={setRole} className="space-y-4">
      <TabsList>
        <TabsTrigger value="driver">{t("driver")}</TabsTrigger>
        <TabsTrigger value="passenger">{t("passenger")}</TabsTrigger>
      </TabsList>
      <TabsContent value="driver">
        <TimeTabs
          items={data.asDriver}
          upcoming={isUpcoming}
          empty={<EmptyState title={t("emptyDriver")} action={action("/trips/new", t("publish"))} />}
          render={(trip) => (
            <DriverTripCard
              key={trip.id}
              trip={trip}
              bookings={data.driverBookings.filter((b) => b.tripId === trip.id)}
            />
          )}
        />
      </TabsContent>
      <TabsContent value="passenger">
        <TimeTabs
          items={data.asPassenger}
          upcoming={({ booking, trip }) =>
            isUpcoming(trip) && (booking.status === "pending" || booking.status === "accepted")
          }
          empty={<EmptyState title={t("emptyPassenger")} action={action("/search", t("find"))} />}
          render={(item) => <PassengerCard key={item.booking.id} {...item} />}
        />
      </TabsContent>
    </Tabs>
  );
}

export default function MyTripsPage() {
  const t = useTranslations("myTrips");
  return (
    <RequireMe>
      {() => (
        <div className="mx-auto max-w-3xl space-y-4">
          <h1 className="text-2xl font-bold">{t("title")}</h1>
          <PendingReviews />
          <Content />
        </div>
      )}
    </RequireMe>
  );
}
