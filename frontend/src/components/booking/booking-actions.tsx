"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/misc";
import { Dialog } from "@/components/ui/overlay";
import { api, type Schemas } from "@/lib/api-client";
import { formatPrice } from "@/lib/format";

type Booking = Schemas["Booking"];

/** POST/PATCH към резервация и опресняване на засегнатите данни. */
export function useBookingAction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: string; body?: unknown }) =>
      api<Booking>(`bookings/${id}/${action}`, {
        method: action === "price" ? "PATCH" : "POST",
        body,
      }),
    onSettled: () =>
      Promise.all(
        ["my-trips", "trip", "trip-private"].map((key) =>
          client.invalidateQueries({ queryKey: [key] }),
        ),
      ),
  });
}

export function BookingStatusBadge({ booking }: { booking: Booking }) {
  const t = useTranslations("booking");
  const tone =
    booking.status === "accepted"
      ? "primary"
      : booking.status === "pending" || booking.status === "completed"
        ? "muted"
        : "destructive";
  return (
    <Badge tone={tone}>{booking.expired ? t("expired") : t(`status.${booking.status}`)}</Badge>
  );
}

/** Действията на пътника върху неговата резервация. */
export function PassengerBookingActions({ booking }: { booking: Booking }) {
  const t = useTranslations("booking");
  const common = useTranslations("common");
  const action = useBookingAction();
  const [confirm, setConfirm] = useState(false);
  const holding = booking.status === "pending" || booking.status === "accepted";
  const upcoming = new Date(booking.departureAt) > new Date();
  const run = (name: string) => action.mutate({ id: booking.id, action: name });

  if (!holding || !upcoming) return null;
  return (
    <div className="space-y-2">
      {booking.priceChangePending != null && (
        <div role="alert" className="space-y-2 rounded-lg border border-primary p-3 text-sm">
          <p className="font-medium">
            {t("newPrice", { price: formatPrice(booking.priceChangePending) })}
          </p>
          <div className="flex gap-2">
            <Button size="sm" disabled={action.isPending} onClick={() => run("price/accept")}>
              {t("acceptPrice")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={action.isPending}
              onClick={() => run("price/reject")}
            >
              {t("rejectPrice")}
            </Button>
          </div>
        </div>
      )}
      <Button variant="outline" size="sm" onClick={() => setConfirm(true)}>
        {t("cancel")}
      </Button>
      <Dialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t("cancel")}
        description={t("cancelConfirm")}
      >
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirm(false)}>
            {common("back")}
          </Button>
          <Button
            variant="destructive"
            disabled={action.isPending}
            onClick={() => {
              run("cancel");
              setConfirm(false);
            }}
          >
            {t("cancel")}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
