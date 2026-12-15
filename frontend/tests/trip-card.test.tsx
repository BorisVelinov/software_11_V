import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TripCard } from "@/components/trip/trip-card";
import type { Schemas } from "@/lib/api-client";

import messages from "../messages/bg.json";

vi.mock("next/link", () => ({
  default: ({ children, ...props }: React.ComponentProps<"a">) => <a {...props}>{children}</a>,
}));

const stop = (city: string, order: number) =>
  ({ city, name: city, order, lat: 42, lng: 25, placeId: "", etaOffsetMin: order * 60, distanceKm: order * 100, meetingPoint: null }) as Schemas["Stop"];

const trip = {
  id: "t1",
  stops: [stop("София", 0), stop("Пловдив", 1), stop("Бургас", 2)],
  departureAt: "2026-12-20T07:00:00Z",
  arrivalAt: "2026-12-20T11:00:00Z",
  segmentPrices: { "0-1": 600, "0-2": 1500, "1-2": 900 },
  segmentSeats: { "0-1": 3, "1-2": 1 },
  originCity: "София",
  destinationCity: "Бургас",
  status: "active",
  bookingMode: "instant",
  driverSnapshot: { name: "Иван", photoURL: "", rating: 4.5, ratingCount: 2, verified: true },
  preferences: { smoking: false, pets: true, music: false, maxTwoBack: false },
} as unknown as Schemas["Trip"];

function show(segment?: Schemas["SearchResult"]) {
  render(
    <NextIntlClientProvider locale="bg" messages={messages}>
      <TripCard trip={trip} segment={segment} />
    </NextIntlClientProvider>,
  );
}

describe("TripCard", () => {
  afterEach(cleanup);

  it("показва цялото пътуване с най-малкия брой свободни места", () => {
    show();
    expect(screen.getByText("София → Бургас")).toBeDefined();
    expect(screen.getByText(/15,00/)).toBeDefined();
    expect(screen.getByText("1 място")).toBeDefined();
  });

  it("показва участъка на пътника с етикет „Минава през“", () => {
    show({
      trip,
      fromStopIndex: 1,
      toStopIndex: 2,
      priceCents: 900,
      seatsAvailable: 1,
      pickupAt: "2026-12-20T08:00:00Z",
      dropoffAt: "2026-12-20T11:00:00Z",
      pickupDetourKm: 0.4,
      dropoffDetourKm: 0.1,
      passThrough: true,
    });
    expect(screen.getByText("Пловдив → Бургас")).toBeDefined();
    expect(screen.getByText("Минава през")).toBeDefined();
    expect(screen.getByText(/9,00/)).toBeDefined();
  });
});
