import { z } from "zod";

import type { PlaceValue } from "@/components/search/place-input";

export interface WizardStop {
  key: number;
  place: PlaceValue | null;
  meetingPoint: { name: string; lat: number; lng: number } | null;
}

export const emptyStop = (key: number): WizardStop => ({ key, place: null, meetingPoint: null });

export function toStopInput(stop: WizardStop) {
  const place = stop.place!;
  return {
    name: place.name,
    lat: place.lat,
    lng: place.lng,
    placeId: place.placeId,
    city: place.city,
    meetingPoint: stop.meetingPoint,
  };
}

export const tripSchema = z.object({
  date: z.string(),
  time: z.string(),
  repeat: z.boolean(),
  weekdays: z.array(z.number()),
  vehicleId: z.string(),
  seats: z.number().int().min(1).max(8),
  consumption: z.number().min(2).max(30).nullable(),
  bookingMode: z.enum(["instant", "manual"]),
  luggage: z.enum(["small", "medium", "large"]),
  chattiness: z.enum(["quiet", "normal", "chatty"]),
  smoking: z.boolean(),
  pets: z.boolean(),
  music: z.boolean(),
  maxTwoBack: z.boolean(),
  note: z.string().max(1000),
});

export type TripValues = z.infer<typeof tripSchema>;
