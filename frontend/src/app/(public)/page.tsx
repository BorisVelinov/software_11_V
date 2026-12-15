import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { RideMap } from "@/components/map/ride-map";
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
    <div className="space-y-10">
      <section className="space-y-4">
        <div className="space-y-1">
          <h1 className="text-3xl font-bold sm:text-4xl">{t("title")}</h1>
          <p className="text-muted-foreground">{t("subtitle")}</p>
        </div>
        <SearchForm />
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">{t("upcoming")}</h2>
        <UpcomingBoard initial={upcoming?.trips ?? []} />
      </section>

      {popular && popular.routes.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">{t("popular")}</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {popular.routes.map((route) => {
              const key = `${route.originCity}-${route.destinationCity}`;
              const href = routeHref(route.originCity, route.destinationCity);
              const card = (
                <Card className="h-full hover:border-primary">
                  <p className="font-semibold">
                    {route.originCity} – {route.destinationCity}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {t("trips", { count: route.trips })} ·{" "}
                    {t("fromPrice", { price: formatPrice(route.minPriceCents) })}
                  </p>
                </Card>
              );
              return href ? (
                <Link key={key} href={href}>
                  {card}
                </Link>
              ) : (
                <div key={key}>{card}</div>
              );
            })}
          </div>
        </section>
      )}

      <RideMap className="h-96" />
    </div>
  );
}
