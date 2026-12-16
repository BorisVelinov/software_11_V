"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { BellRing, Pencil, SlidersHorizontal } from "lucide-react";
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
import { formatDate } from "@/lib/format";
import { decodePolyline, sliceLine } from "@/lib/geo";

import type { PlaceValue } from "./place-input";
import { SearchForm } from "./search-form";
import type { SearchValues } from "./search-href";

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

/** След търсене формата се свива до един ред, за да се виждат резултатите. */
function SearchSummary({ values }: { values: SearchValues }) {
  const t = useTranslations("search");
  const common = useTranslations("common");
  const [editing, setEditing] = useState(!values.from || !values.to);
  if (editing) return <SearchForm initial={values} />;
  return (
    <button
      type="button"
      aria-label={t("change")}
      onClick={() => setEditing(true)}
      className="flex w-full items-center gap-3 rounded-2xl bg-card p-4 text-left hover:bg-muted"
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-lg font-semibold">
          {values.from?.name} → {values.to?.name}
        </span>
        <span className="text-sm text-muted-foreground">
          {values.date ? formatDate(values.date) : t("anyDate")},{" "}
          {common("seats", { count: values.seats })}
        </span>
      </span>
      <Pencil aria-hidden className="size-5 text-primary" />
    </button>
  );
}

export function SearchView() {
  const params = useSearchParams();
  const router = useRouter();
  const t = useTranslations("search");
  const { data: me } = useMe();
  const [filters, setFilters] = useState<Filters>({ sort: "departure" });
  const [showFilters, setShowFilters] = useState(false);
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
      <SearchSummary key={params.toString()} values={{ from, to, date, seats }} />

      {!from || !to ? (
        <EmptyState title={t("title")} text={t("start")} />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <h1 className="w-full text-2xl font-bold">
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
            <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-card p-4">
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

          <div className="space-y-3">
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
          <RideMap
            routes={active ? [active.trip.routeGeometry] : []}
            highlight={highlight}
            markers={markers}
          />
        </>
      )}
    </div>
  );
}
