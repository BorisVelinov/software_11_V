"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { BellRing, SlidersHorizontal } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { RideMap, type MapMarker } from "@/components/map/ride-map";
import { TripCard } from "@/components/trip/trip-card";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Select } from "@/components/ui/field";
import { EmptyState, SkeletonList } from "@/components/ui/misc";
import { useMe } from "@/hooks/use-me";
import { api, type Schemas } from "@/lib/api-client";
import { decodePolyline, sliceLine } from "@/lib/geo";
import { cn } from "@/lib/utils";

import type { PlaceValue } from "./place-input";
import { SearchForm } from "./search-form";

const FILTERS = [
  ["instant_only", "instantOnly"],
  ["max_two_back", "maxTwoBack"],
  ["no_smoking", "noSmoking"],
  ["pets_allowed", "petsAllowed"],
  ["verified_only", "verifiedOnly"],
] as const;

type FilterKey = (typeof FILTERS)[number][0];

interface Filters extends Partial<Record<FilterKey, boolean>> {
  sort: "departure" | "price" | "distance" | "rating";
  radius_km?: number;
  hour_from?: number;
  hour_to?: number;
}

function readPlace(params: URLSearchParams, prefix: "from" | "to"): PlaceValue | null {
  const lat = Number(params.get(`${prefix}Lat`));
  const lng = Number(params.get(`${prefix}Lng`));
  const name = params.get(`${prefix}Name`) ?? "";
  return lat && lng ? { name, lat, lng, city: name, placeId: "" } : null;
}

export function SearchView() {
  const params = useSearchParams();
  const router = useRouter();
  const t = useTranslations("search");
  const { data: me } = useMe();
  const [filters, setFilters] = useState<Filters>({ sort: "departure" });
  const [showFilters, setShowFilters] = useState(false);
  const [tab, setTab] = useState<"list" | "map">("list");
  const [selected, setSelected] = useState<string | null>(null);

  const from = readPlace(params, "from");
  const to = readPlace(params, "to");
  const date = params.get("date") ?? "";
  const seats = Number(params.get("seats") ?? 1);

  const { data, isFetching, error } = useQuery({
    queryKey: ["search", params.toString(), filters],
    queryFn: () =>
      api<Schemas["SearchResponse"]>("search", {
        query: {
          from_lat: from!.lat,
          from_lng: from!.lng,
          to_lat: to!.lat,
          to_lng: to!.lng,
          date,
          seats,
          ...filters,
        },
      }),
    enabled: Boolean(from && to),
  });

  const saveAlert = useMutation({
    mutationFn: () =>
      api("saved-searches", {
        method: "POST",
        body: {
          from: { name: from!.name, lat: from!.lat, lng: from!.lng },
          to: { name: to!.name, lat: to!.lat, lng: to!.lng },
          date: date || null,
          radiusKm: data?.radiusKm ?? 10,
        },
      }),
    onSuccess: () => toast.success(t("alertSaved")),
  });

  const results = data?.results ?? [];
  const active = results.find((r) => r.trip.id === selected) ?? results[0];
  const markers: MapMarker[] = [];
  if (from) markers.push({ ...from, kind: "pickup", label: from.name });
  if (to) markers.push({ ...to, kind: "dropoff", label: to.name });
  const highlight =
    active && from && to
      ? sliceLine(decodePolyline(active.trip.routeGeometry), [from.lng, from.lat], [to.lng, to.lat])
      : [];

  const set = (patch: Partial<Filters>) => setFilters((current) => ({ ...current, ...patch }));

  return (
    <div className="space-y-4">
      <SearchForm key={params.toString()} initial={{ from, to, date, seats }} />

      {!from || !to ? (
        <EmptyState title={t("title")} text={t("start")} />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <h1 className="mr-auto text-lg font-semibold">
              {isFetching ? "…" : t("results", { count: results.length })}
            </h1>
            <Field label={t("radius")}>
              {(field) => (
                <Select
                  {...field}
                  value={filters.radius_km ?? data?.radiusKm ?? 10}
                  onChange={(e) => set({ radius_km: Number(e.target.value) })}
                >
                  {[5, 10, 20, 30].map((km) => (
                    <option key={km} value={km}>
                      {km} км
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label={t("sort")}>
              {(field) => (
                <Select
                  {...field}
                  value={filters.sort}
                  onChange={(e) => set({ sort: e.target.value as Filters["sort"] })}
                >
                  {(["departure", "price", "distance", "rating"] as const).map((key) => (
                    <option key={key} value={key}>
                      {t(`sortValues.${key}`)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Button
              variant="outline"
              aria-expanded={showFilters}
              onClick={() => setShowFilters((v) => !v)}
            >
              <SlidersHorizontal />
              {t("filters")}
            </Button>
          </div>

          {showFilters && (
            <div className="flex flex-wrap items-center gap-4 rounded-xl border bg-card p-4">
              {FILTERS.map(([key, label]) => (
                <Checkbox
                  key={key}
                  label={t(label)}
                  checked={Boolean(filters[key])}
                  onChange={(e) => set({ [key]: e.target.checked })}
                />
              ))}
              <div className="flex items-center gap-2 text-sm">
                <span>{t("hours")}</span>
                {(["hour_from", "hour_to"] as const).map((key) => (
                  <Select
                    key={key}
                    aria-label={`${t("hours")} ${key === "hour_from" ? t("from") : t("to")}`}
                    className="w-24"
                    value={filters[key] ?? ""}
                    onChange={(e) =>
                      set({ [key]: e.target.value === "" ? undefined : Number(e.target.value) })
                    }
                  >
                    <option value="">–</option>
                    {Array.from({ length: 24 }, (_, i) => (key === "hour_to" ? i + 1 : i)).map(
                      (hour) => (
                        <option key={hour} value={hour}>
                          {hour}:00
                        </option>
                      ),
                    )}
                  </Select>
                ))}
              </div>
            </div>
          )}

          <div role="tablist" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 lg:hidden">
            {(["list", "map"] as const).map((key) => (
              <button
                key={key}
                role="tab"
                type="button"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={cn(
                  "rounded-md py-1.5 text-sm font-medium",
                  tab === key && "bg-card shadow-sm",
                )}
              >
                {t(key)}
              </button>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,26rem)_1fr]">
            <div className={cn("space-y-3", tab !== "list" && "hidden lg:block")}>
              {error && <p className="text-sm text-destructive">{error.message}</p>}
              {isFetching && !data ? <SkeletonList /> : null}
              {data && results.length === 0 && (
                <EmptyState
                  title={t("emptyTitle")}
                  text={t("emptyText")}
                  action={
                    <Button
                      disabled={saveAlert.isPending || saveAlert.isSuccess}
                      onClick={() =>
                        me
                          ? saveAlert.mutate()
                          : router.push(
                              `/login?next=${encodeURIComponent(`/search?${params.toString()}`)}`,
                            )
                      }
                    >
                      <BellRing />
                      {t("saveAlert")}
                    </Button>
                  }
                />
              )}
              {results.map((result) => (
                <TripCard
                  key={result.trip.id}
                  trip={result.trip}
                  segment={result}
                  active={active?.trip.id === result.trip.id}
                  onHover={() => setSelected(result.trip.id)}
                  href={`/trips/${result.trip.id}?from=${result.fromStopIndex}&to=${result.toStopIndex}`}
                />
              ))}
            </div>
            <div className={cn(tab !== "map" && "hidden lg:block")}>
              <RideMap
                className="h-[60dvh] lg:sticky lg:top-20 lg:h-[calc(100dvh-7rem)]"
                routes={active ? [active.trip.routeGeometry] : []}
                highlight={highlight}
                markers={markers}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
