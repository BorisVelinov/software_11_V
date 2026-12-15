"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageSquare, Phone, Share2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { BookingStatusBadge, PassengerBookingActions } from "@/components/booking/booking-actions";
import { useOpenChat } from "@/components/chat/use-open-chat";
import { RideMap, type MapMarker } from "@/components/map/ride-map";
import { Button } from "@/components/ui/button";
import { Field, Select, Textarea } from "@/components/ui/field";
import { Avatar, Badge, Card, EmptyState, SkeletonList, Stars } from "@/components/ui/misc";
import { Dialog } from "@/components/ui/overlay";
import { useMe } from "@/hooks/use-me";
import { api, type Schemas } from "@/lib/api-client";
import { addMinutes, formatDateTime, formatDuration, formatKm, formatPrice, formatTime } from "@/lib/format";
import { decodePolyline, sliceLine } from "@/lib/geo";

import { PreferenceIcons } from "./trip-card";
import { ReportButton } from "./report-button";

type TripDetail = Schemas["TripDetail"];

function freeSeats(trip: TripDetail, from: number, to: number): number {
  let free = Infinity;
  for (let i = from; i < to; i++) free = Math.min(free, trip.segmentSeats[`${i}-${i + 1}`] ?? 0);
  return Number.isFinite(free) ? free : 0;
}

export function TripView({ tripId }: { tripId: string }) {
  const t = useTranslations("trip");
  const common = useTranslations("common");
  const params = useSearchParams();
  const router = useRouter();
  const client = useQueryClient();
  const { data: me } = useMe();
  const openChat = useOpenChat();

  const { data: trip, isPending, error } = useQuery({
    queryKey: ["trip", tripId, me?.id ?? null],
    queryFn: () => api<TripDetail>(`trips/${tripId}`),
    refetchInterval: 60_000,
  });
  const { data: mine } = useQuery({
    queryKey: ["my-trips"],
    queryFn: () => api<Schemas["MyTrips"]>("my-trips"),
    enabled: Boolean(me),
  });
  const booking = mine?.asPassenger.find(
    (item) =>
      item.booking.tripId === tripId && ["pending", "accepted", "completed"].includes(item.booking.status),
  )?.booking;
  const isDriver = Boolean(me && trip && me.id === trip.driverId);
  const confirmed = booking?.status === "accepted" || booking?.status === "completed";
  const { data: secret } = useQuery({
    queryKey: ["trip-private", tripId],
    queryFn: () => api<Schemas["TripPrivate"]>(`trips/${tripId}/private`),
    enabled: confirmed || isDriver,
  });

  const [segment, setSegment] = useState<{ from: number; to: number } | null>(null);
  const [open, setOpen] = useState(false);
  const [seats, setSeats] = useState(1);
  const [note, setNote] = useState("");

  const book = useMutation({
    mutationFn: (body: Schemas["BookingCreate"]) =>
      api<Schemas["Booking"]>("bookings", { method: "POST", body }),
    onSuccess: (result) => {
      setOpen(false);
      toast.success(t(result.status === "accepted" ? "booked" : "requested"));
    },
    onSettled: () =>
      Promise.all(
        ["my-trips", "trip"].map((key) => client.invalidateQueries({ queryKey: [key] })),
      ),
  });

  if (isPending) return <SkeletonList />;
  if (error) return <EmptyState title={error.message} />;

  const last = trip.stops.length - 1;
  const clamp = (value: string | null, fallback: number) => {
    const n = value === null ? fallback : Number(value);
    return Number.isInteger(n) && n >= 0 && n <= last ? n : fallback;
  };
  let from = booking?.fromStopIndex ?? segment?.from ?? clamp(params.get("from"), 0);
  let to = booking?.toStopIndex ?? segment?.to ?? clamp(params.get("to"), last);
  if (from >= to) [from, to] = [0, last];

  const price = trip.segmentPrices[`${from}-${to}`] ?? 0;
  const free = freeSeats(trip, from, to);
  const departed = new Date(trip.departureAt) <= new Date();
  const open_ = trip.status === "active" || trip.status === "full";

  const markers: MapMarker[] = trip.stops.map((stop, i) => ({
    lat: stop.lat,
    lng: stop.lng,
    label: stop.name,
    kind: i === 0 ? "start" : i === last ? "end" : "stop",
  }));
  for (const stop of trip.stops) {
    if (stop.meetingPoint) {
      markers.push({ ...stop.meetingPoint, kind: "meeting", label: stop.meetingPoint.name });
    }
  }
  const line = decodePolyline(trip.routeGeometry);
  const highlight =
    from === 0 && to === last
      ? []
      : sliceLine(
          line,
          [trip.stops[from]!.lng, trip.stops[from]!.lat],
          [trip.stops[to]!.lng, trip.stops[to]!.lat],
        );

  async function share() {
    const data = { title: t("title", { from: trip!.originCity, to: trip!.destinationCity }), url: window.location.href };
    if (navigator.share) {
      await navigator.share(data).catch(() => undefined);
    } else {
      await navigator.clipboard.writeText(data.url);
      toast.success(t("copied"));
    }
  }

  const blocker = !open_
    ? t(trip.status === "cancelled" ? "cancelled" : "completed")
    : departed
      ? t("departed")
      : trip.blocked
        ? t("blocked")
        : free < 1
          ? t("full")
          : null;

  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">
          {t("title", { from: trip.originCity, to: trip.destinationCity })}
        </h1>
        <p className="text-muted-foreground">
          {formatDateTime(trip.departureAt)} ·{" "}
          {t("duration", {
            duration: formatDuration(trip.durationMin),
            distance: formatKm(trip.distanceKm),
          })}
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-4">
          <RideMap className="h-96" routes={[trip.routeGeometry]} highlight={highlight} markers={markers} />

          <Card className="space-y-3">
            <h2 className="font-semibold">{t("stops")}</h2>
            <ol className="relative space-y-3 border-l-2 border-primary/40 pl-4">
              {trip.stops.map((stop, i) => (
                <li key={stop.order} className={i < from || i > to ? "opacity-50" : ""}>
                  <span className="absolute -left-[7px] mt-1.5 size-3 rounded-full border-2 border-primary bg-card" />
                  <p className="text-sm font-semibold">
                    {formatTime(addMinutes(trip.departureAt, stop.etaOffsetMin))} · {stop.name}
                  </p>
                  {stop.meetingPoint && (
                    <p className="text-xs text-muted-foreground">{stop.meetingPoint.name}</p>
                  )}
                </li>
              ))}
            </ol>
          </Card>

          <Card className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <Link href={`/u/${trip.driverId}`} className="flex items-center gap-3">
                <Avatar src={trip.driverSnapshot.photoURL} name={trip.driverSnapshot.name} size={48} />
                <span>
                  <span className="block text-xs text-muted-foreground">{t("driver")}</span>
                  <span className="font-semibold">{trip.driverSnapshot.name}</span>
                  {trip.driverSnapshot.ratingCount > 0 && (
                    <span className="flex items-center gap-1 text-xs">
                      <Stars value={trip.driverSnapshot.rating} />({trip.driverSnapshot.ratingCount})
                    </span>
                  )}
                </span>
              </Link>
              <div className="ml-auto">
                <PreferenceIcons trip={trip} />
              </div>
            </div>
            {trip.vehicle && (
              <p className="text-sm">
                <span className="text-muted-foreground">{t("car")}: </span>
                {trip.vehicle.make} {trip.vehicle.model}, {trip.vehicle.color}, {trip.vehicle.year}
              </p>
            )}
            {trip.note && (
              <div>
                <h3 className="text-sm font-semibold">{t("note")}</h3>
                <p className="text-sm whitespace-pre-line">{trip.note}</p>
              </div>
            )}
          </Card>

          <Card className="space-y-2">
            <h2 className="font-semibold">{t("passengers")}</h2>
            {!me && <p className="text-sm text-muted-foreground">{t("loginToSee")}</p>}
            {me && trip.passengers.length === 0 && (
              <p className="text-sm text-muted-foreground">{t("noPassengers")}</p>
            )}
            <div className="flex flex-wrap gap-3">
              {trip.passengers.map((p) => (
                <Link key={p.uid} href={`/u/${p.uid}`} className="flex items-center gap-2 text-sm">
                  <Avatar src={p.photoURL} name={p.name} size={32} />
                  {p.name}
                </Link>
              ))}
            </div>
          </Card>
        </div>

        <aside className="space-y-4">
          <Card className="space-y-3 lg:sticky lg:top-20">
            <h2 className="font-semibold">{t("segment")}</h2>
            <div className="grid grid-cols-2 gap-2">
              <Field label={t("boarding")}>
                {(f) => (
                  <Select
                    {...f}
                    disabled={Boolean(booking)}
                    value={from}
                    onChange={(e) => {
                      const value = Number(e.target.value);
                      setSegment({ from: value, to: Math.max(to, value + 1) });
                    }}
                  >
                    {trip.stops.slice(0, -1).map((stop, i) => (
                      <option key={stop.order} value={i}>
                        {stop.city}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label={t("leaving")}>
                {(f) => (
                  <Select
                    {...f}
                    disabled={Boolean(booking)}
                    value={to}
                    onChange={(e) => setSegment({ from, to: Number(e.target.value) })}
                  >
                    {trip.stops.map((stop, i) =>
                      i > from ? (
                        <option key={stop.order} value={i}>
                          {stop.city}
                        </option>
                      ) : null,
                    )}
                  </Select>
                )}
              </Field>
            </div>
            <p className="text-2xl font-bold text-primary">
              {formatPrice(booking?.priceCents ?? price)}{" "}
              <span className="text-sm font-normal text-muted-foreground">
                {common("perPerson")}
              </span>
            </p>
            <p className="text-sm">{t("seatsLeft", { count: free })}</p>
            <Badge>{t(trip.bookingMode === "instant" ? "instant" : "manual")}</Badge>

            {isDriver ? (
              <>
                <p className="text-sm text-muted-foreground">{t("own")}</p>
                <Button asChild className="w-full">
                  <Link href="/my-trips">{t("manage")}</Link>
                </Button>
              </>
            ) : booking ? (
              <div className="space-y-2 border-t pt-3">
                <p className="flex items-center justify-between text-sm font-semibold">
                  {t("yourBooking")} · {common("seats", { count: booking.seats })}
                  <BookingStatusBadge booking={booking} />
                </p>
                <PassengerBookingActions booking={booking} />
              </div>
            ) : blocker ? (
              <p role="status" className="text-sm font-medium text-destructive">
                {blocker}
              </p>
            ) : (
              <Button
                size="lg"
                className="w-full"
                onClick={() => {
                  if (me) setOpen(true);
                  else router.push(`/login?next=${encodeURIComponent(`/trips/${tripId}`)}`);
                }}
              >
                {t("book")}
              </Button>
            )}

            {!isDriver && !trip.blocked && (
              <Button
                variant="outline"
                className="w-full"
                disabled={openChat.isPending}
                onClick={() => (me ? openChat.mutate({ tripId }) : router.push("/login"))}
              >
                <MessageSquare />
                {t("message")}
              </Button>
            )}
            <div className="flex justify-between">
              <Button variant="ghost" size="sm" onClick={() => void share()}>
                <Share2 />
                {t("share")}
              </Button>
              {!isDriver && <ReportButton type="trip" id={tripId} />}
            </div>
          </Card>

          {secret && (confirmed || isDriver) && (
            <Card className="space-y-2">
              <h2 className="font-semibold">{t("contacts")}</h2>
              <p className="text-sm">
                {t("plate")}: <strong>{secret.plate}</strong>
              </p>
              {secret.contacts.map((contact) => (
                <a
                  key={contact.uid}
                  href={`tel:${contact.phone}`}
                  className="flex items-center gap-2 text-sm underline"
                >
                  <Phone aria-hidden className="size-4" />
                  {contact.name}: {contact.phone}
                </a>
              ))}
            </Card>
          )}
        </aside>
      </div>

      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t("bookingTitle")}
        description={`${trip.stops[from]!.city} → ${trip.stops[to]!.city} · ${formatDateTime(addMinutes(trip.departureAt, trip.stops[from]!.etaOffsetMin))}`}
      >
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            book.mutate({ tripId, fromStopIndex: from, toStopIndex: to, seats, note });
          }}
        >
          <Field label={t("seatsLeft", { count: free })}>
            {(f) => (
              <Select {...f} value={seats} onChange={(e) => setSeats(Number(e.target.value))}>
                {Array.from({ length: free }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {common("seats", { count: n })}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t("bookingNote")}>
            {(f) => <Textarea {...f} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}
          </Field>
          <p className="text-lg font-bold">{formatPrice(price * seats)}</p>
          <p className="text-sm text-muted-foreground">{t("payment")}</p>
          <Button type="submit" className="w-full" disabled={book.isPending}>
            {t("book")}
          </Button>
        </form>
      </Dialog>
    </div>
  );
}
