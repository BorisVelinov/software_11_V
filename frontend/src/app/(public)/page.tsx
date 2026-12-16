import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { SearchForm } from "@/components/search/search-form";
import { UpcomingBoard } from "@/components/trip/upcoming-board";
import { Card } from "@/components/ui/misc";
import { CITIES } from "@/config/cities";
import type { Schemas } from "@/lib/api-client";
import { formatPrice } from "@/lib/format";
import { serverGet } from "@/lib/server-api";

export const dynamic = "force-dynamic";

function routeHref(origin: string, destination: string): string | null {
  const from = CITIES.find((city) => city.name === origin);
  const to = CITIES.find((city) => city.name === destination);
  return from && to ? `/route/${from.slug}-${to.slug}` : null;
}

export default async function HomePage() {
  const t = await getTranslations("home");
  const [upcoming, popular] = await Promise.all([
    serverGet<Schemas["TripList"]>("trips", { limit: 12 }),
    serverGet<Schemas["PopularRoutes"]>("trips/popular"),
  ]);

  return (
    <div className="space-y-7">
      <section className="space-y-3">
        <h1 className="text-2xl font-bold text-balance">{t("title")}</h1>
        <SearchForm />
      </section>

      <UpcomingBoard initial={upcoming?.trips ?? []} />

      {popular && popular.routes.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-bold">{t("popular")}</h2>
          <Card className="divide-y overflow-hidden p-0">
            {popular.routes.map((route) => {
              const key = `${route.originCity}-${route.destinationCity}`;
              const href = routeHref(route.originCity, route.destinationCity);
              const row = (
                <span className="flex min-h-14 items-center justify-between gap-3 px-4 py-2">
                  <span>
                    <span className="block font-semibold">
                      {route.originCity} – {route.destinationCity}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {t("trips", { count: route.trips })}
                    </span>
                  </span>
                  <span className="font-semibold whitespace-nowrap">
                    {t("fromPrice", { price: formatPrice(route.minPriceCents) })}
                  </span>
                </span>
              );
              return href ? (
                <Link key={key} href={href} className="block hover:bg-muted">
                  {row}
                </Link>
              ) : (
                <div key={key}>{row}</div>
              );
            })}
          </Card>
        </section>
      )}
    </div>
  );
}
