import type { MetadataRoute } from "next";

import { appConfig } from "@/config/app";
import { POPULAR_ROUTE_SLUGS } from "@/config/cities";
import type { Schemas } from "@/lib/api-client";
import { serverGet } from "@/lib/server-api";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages = ["", "/search", "/how-it-works", "/safety", "/terms", "/privacy", "/contacts"];
  const upcoming = await serverGet<Schemas["TripList"]>("trips", { limit: 50 });
  return [
    ...pages.map((path) => ({ url: `${appConfig.siteUrl}${path}` })),
    ...POPULAR_ROUTE_SLUGS.map((slug) => ({
      url: `${appConfig.siteUrl}/route/${slug}`,
      changeFrequency: "daily" as const,
    })),
    ...(upcoming?.trips ?? []).map((trip) => ({ url: `${appConfig.siteUrl}/trips/${trip.id}` })),
  ];
}
