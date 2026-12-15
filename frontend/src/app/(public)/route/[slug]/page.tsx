import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { RideMap } from "@/components/map/ride-map";
import { searchHref } from "@/components/search/search-href";
import { TripCard } from "@/components/trip/trip-card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import { parseRouteSlug, type City } from "@/config/cities";
import type { Schemas } from "@/lib/api-client";
import { serverGet } from "@/lib/server-api";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const cities = parseRouteSlug(slug);
  if (!cities) return {};
  const t = await getTranslations("routePage");
  const names = { from: cities[0].name, to: cities[1].name };
  return {
    title: t("title", names),
    description: t("description", names),
    alternates: { canonical: `/route/${slug}` },
  };
}

const place = (city: City) => ({ ...city, city: city.name, placeId: "" });

export default async function RoutePage({ params }: Props) {
  const { slug } = await params;
  const cities = parseRouteSlug(slug);
  if (!cities) notFound();
  const [from, to] = cities;
  const t = await getTranslations("routePage");
  const data = await serverGet<Schemas["SearchResponse"]>("search", {
    from_lat: from.lat,
    from_lng: from.lng,
    to_lat: to.lat,
    to_lng: to.lng,
  });
  const names = { from: from.name, to: to.name };
  const href = searchHref({ from: place(from), to: place(to), date: "", seats: 1 });

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">{t("title", names)}</h1>
        <p className="text-muted-foreground">{t("description", names)}</p>
        <Button asChild>
          <Link href={href}>{t("search")}</Link>
        </Button>
      </div>
      {data?.results.length ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.results.map((result) => (
            <TripCard key={result.trip.id} trip={result.trip} segment={result} />
          ))}
        </div>
      ) : (
        <EmptyState title={t("empty")} />
      )}
      <RideMap
        className="h-80"
        markers={[
          { lat: from.lat, lng: from.lng, kind: "start", label: from.name },
          { lat: to.lat, lng: to.lng, kind: "end", label: to.name },
        ]}
      />
    </div>
  );
}
