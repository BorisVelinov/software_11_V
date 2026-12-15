"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Copy, MessageSquare, Pencil } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { useOpenChat } from "@/components/chat/use-open-chat";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Avatar, Badge, Card } from "@/components/ui/misc";
import { Dialog } from "@/components/ui/overlay";
import { api, type Schemas } from "@/lib/api-client";
import { formatDateTime, formatPrice, sofiaToIso, toSofiaInputs } from "@/lib/format";

import { BookingStatusBadge, useBookingAction } from "./booking-actions";

type Trip = Schemas["Trip"];
type Booking = Schemas["Booking"];

function PassengerRow({ trip, booking }: { trip: Trip; booking: Booking }) {
  const t = useTranslations("myTrips");
  const b = useTranslations("booking");
  const common = useTranslations("common");
  const action = useBookingAction();
  const openChat = useOpenChat();
  const [editing, setEditing] = useState(false);
  const [euros, setEuros] = useState(booking.priceCents / 100);
  const departed = new Date(trip.departureAt) <= new Date();
  const holding = booking.status === "pending" || booking.status === "accepted";
  const run = (name: string, body?: unknown) =>
    action.mutate({ id: booking.id, action: name, body });

  return (
    <li className="space-y-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link href={`/u/${booking.passengerId}`} className="flex items-center gap-2 font-medium">
          <Avatar src={booking.passengerPhotoURL} name={booking.passengerName} size={32} />
          {booking.passengerName}
        </Link>
        <span className="text-muted-foreground">
          {trip.stops[booking.fromStopIndex]?.city} → {trip.stops[booking.toStopIndex]?.city} ·{" "}
          {common("seats", { count: booking.seats })} · {formatPrice(booking.priceCents)}
        </span>
        <BookingStatusBadge booking={booking} />
        {booking.priceChangePending != null && (
          <Badge>{b("waitingPrice", { price: formatPrice(booking.priceChangePending) })}</Badge>
        )}
      </div>
      {booking.note && <p className="text-sm">„{booking.note}“</p>}
      <div className="flex flex-wrap gap-2">
        {booking.status === "pending" && !departed && (
          <>
            <Button size="sm" disabled={action.isPending} onClick={() => run("accept")}>
              {t("accept")}
            </Button>
            <Button size="sm" variant="outline" disabled={action.isPending} onClick={() => run("reject")}>
              {t("reject")}
            </Button>
          </>
        )}
        {holding && !departed && (
          <>
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
              {t("changePrice")}
            </Button>
            {booking.status === "accepted" && (
              <Button size="sm" variant="ghost" disabled={action.isPending} onClick={() => run("cancel")}>
                {t("removePassenger")}
              </Button>
            )}
          </>
        )}
        {departed && (booking.status === "accepted" || booking.status === "completed") && (
          <Button size="sm" variant="outline" disabled={action.isPending} onClick={() => run("no-show")}>
            {t("noShow")}
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          onClick={() => openChat.mutate({ tripId: trip.id, otherUserId: booking.passengerId })}
        >
          <MessageSquare />
          <span className="sr-only">{booking.passengerName}</span>
        </Button>
      </div>
      <Dialog
        open={editing}
        onOpenChange={setEditing}
        title={t("changePrice")}
        description={t("priceHint")}
      >
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            run("price", { priceCents: Math.round(euros * 100) });
            setEditing(false);
          }}
        >
          <Field label={t("priceFor", { name: booking.passengerName })}>
            {(f) => (
              <Input {...f} type="number" step="0.5" min={0} value={euros} onChange={(e) => setEuros(Number(e.target.value))} />
            )}
          </Field>
          <Button type="submit">{common("save")}</Button>
        </form>
      </Dialog>
    </li>
  );
}

export function DriverTripCard({ trip, bookings }: { trip: Trip; bookings: Booking[] }) {
  const t = useTranslations("myTrips");
  const common = useTranslations("common");
  const wizard = useTranslations("wizard");
  const client = useQueryClient();
  const openChat = useOpenChat();
  const [editing, setEditing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const initial = toSofiaInputs(trip.departureAt);
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [seats, setSeats] = useState(trip.seatsTotal);
  const open = trip.status === "active" || trip.status === "full";
  const upcoming = open && new Date(trip.departureAt) > new Date();
  const refresh = () => client.invalidateQueries({ queryKey: ["my-trips"] });

  const update = useMutation({
    mutationFn: () => {
      const departureAt = sofiaToIso(date, time);
      const moved = date !== initial.date || time !== initial.time;
      return api(`trips/${trip.id}`, {
        method: "PATCH",
        body: { seats, departureAt: moved ? departureAt : null },
      });
    },
    onSuccess: () => setEditing(false),
    onSettled: refresh,
  });
  const cancel = useMutation({
    mutationFn: () => api(`trips/${trip.id}/cancel`, { method: "POST" }),
    onSuccess: () => setCancelling(false),
    onSettled: refresh,
  });

  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link href={`/trips/${trip.id}`} className="font-semibold hover:underline">
            {trip.originCity} → {trip.destinationCity}
          </Link>
          <p className="text-sm text-muted-foreground">
            {formatDateTime(trip.departureAt)} ·{" "}
            {formatPrice(trip.segmentPrices[`0-${trip.stops.length - 1}`] ?? 0)}
          </p>
        </div>
        <Badge tone={open ? "primary" : "muted"}>{t(`status.${trip.status}`)}</Badge>
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold">{t("requests")}</h3>
        {bookings.length === 0 && <p className="text-sm text-muted-foreground">{t("noRequests")}</p>}
        <ul className="space-y-2">
          {bookings.map((booking) => (
            <PassengerRow key={booking.id} trip={trip} booking={booking} />
          ))}
        </ul>
      </div>

      <div className="flex flex-wrap gap-2 border-t pt-3">
        {upcoming && (
          <>
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
              <Pencil />
              {t("editTrip")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setCancelling(true)}>
              {t("cancelTrip")}
            </Button>
          </>
        )}
        {open && (
          <Button size="sm" variant="ghost" onClick={() => openChat.mutate({ tripId: trip.id, type: "group" })}>
            <MessageSquare />
            {t("groupChat")}
          </Button>
        )}
        <Button asChild size="sm" variant="ghost">
          <Link href={`/trips/new?copy=${trip.id}`}>
            <Copy />
            {t("copy")}
          </Link>
        </Button>
      </div>

      <Dialog open={editing} onOpenChange={setEditing} title={t("editTitle")} description={t("timeHint")}>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            update.mutate();
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label={wizard("departureDate")}>
              {(f) => <Input {...f} type="date" required value={date} onChange={(e) => setDate(e.target.value)} />}
            </Field>
            <Field label={wizard("departureTime")}>
              {(f) => <Input {...f} type="time" required value={time} onChange={(e) => setTime(e.target.value)} />}
            </Field>
          </div>
          <Field label={t("seatsTotal")}>
            {(f) => (
              <Input {...f} type="number" min={1} max={8} value={seats} onChange={(e) => setSeats(Number(e.target.value))} />
            )}
          </Field>
          <Button type="submit" disabled={update.isPending}>
            {common("save")}
          </Button>
        </form>
      </Dialog>

      <Dialog open={cancelling} onOpenChange={setCancelling} title={t("cancelTrip")} description={t("cancelTripConfirm")}>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setCancelling(false)}>
            {common("back")}
          </Button>
          <Button variant="destructive" disabled={cancel.isPending} onClick={() => cancel.mutate()}>
            {t("cancelTrip")}
          </Button>
        </div>
      </Dialog>
    </Card>
  );
}
