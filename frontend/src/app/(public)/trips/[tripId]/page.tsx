import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { TripView } from "@/components/trip/trip-view";
import { SkeletonList } from "@/components/ui/misc";
import type { Schemas } from "@/lib/api-client";
import { formatDateTime, formatPrice } from "@/lib/format";
import { serverGet } from "@/lib/server-api";

interface Props {
  params: Promise<{ tripId: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { tripId } = await params;
  const trip = await serverGet<Schemas["TripDetail"]>(`trips/${encodeURIComponent(tripId)}`);
  if (!trip) return {};
  const t = await getTranslations("trip");
  const route = { from: trip.originCity, to: trip.destinationCity };
  const title = t("title", route);
  const description = t("metaDescription", {
    ...route,
    date: formatDateTime(trip.departureAt),
    price: formatPrice(trip.segmentPrices[`0-${trip.stops.length - 1}`] ?? 0),
  });
  return {
    title,
    description,
    openGraph: { title, description, url: `/trips/${tripId}` },
  };
}

export default async function TripPage({ params }: Props) {
  const { tripId } = await params;
  return (
    <Suspense fallback={<SkeletonList />}>
      <TripView tripId={tripId} />
    </Suspense>
  );
}
