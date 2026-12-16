"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPin, Plus, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

import { RideMap, type MapMarker } from "@/components/map/ride-map";
import { VehicleForm } from "@/components/profile/vehicle-form";
import { PlaceInput, type PlaceValue } from "@/components/search/place-input";
import { useShell } from "@/components/shell/shell-context";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Card, EmptyState, Skeleton } from "@/components/ui/misc";
import { Dialog } from "@/components/ui/overlay";
import type { Me } from "@/hooks/use-me";
import { api, type Schemas } from "@/lib/api-client";
import { formatDateTime, formatDuration, formatKm, formatPrice, sofiaToIso, toSofiaInputs } from "@/lib/format";
import { cn } from "@/lib/utils";

import { emptyStop, toStopInput, tripSchema, type TripValues, type WizardStop } from "./types";

const STEPS = ["route", "map", "time", "seats", "price", "details", "review"] as const;
const MAX_STOPS = 7;

interface Props {
  me: Me;
  vehicles: Schemas["Vehicle"][];
  template?: Schemas["TripDetail"];
}

function initialStops(template?: Schemas["TripDetail"]): WizardStop[] {
  if (!template) return [emptyStop(0), emptyStop(1)];
  return template.stops.map((stop, key) => ({
    key,
    place: {
      name: stop.name,
      lat: stop.lat,
      lng: stop.lng,
      placeId: stop.placeId,
      city: stop.city,
    },
    meetingPoint: stop.meetingPoint ?? null,
  }));
}

export function TripWizard({ me, vehicles, template }: Props) {
  const t = useTranslations("wizard");
  const common = useTranslations("common");
  const profile = useTranslations("profile");
  const tripT = useTranslations("trip");
  const search = useTranslations("search");
  const router = useRouter();
  const client = useQueryClient();
  const { setDetent } = useShell();

  const [step, setStep] = useState(0);
  const [stops, setStops] = useState(() => initialStops(template));
  const [nextKey, setNextKey] = useState(() => initialStops(template).length);
  const [routeIndex, setRouteIndex] = useState(0);
  const [pinFor, setPinFor] = useState<number | null>(null);
  const [price, setPrice] = useState<number | null>(
    template?.segmentPrices[`0-${template.stops.length - 1}`] ?? null,
  );
  const [overrides, setOverrides] = useState<Record<string, number>>({});
  const [vehicleDialog, setVehicleDialog] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const form = useForm<TripValues>({
    resolver: zodResolver(tripSchema),
    defaultValues: {
      date: "",
      time: template ? toSofiaInputs(template.departureAt).time : "",
      repeat: false,
      weekdays: [],
      vehicleId: template?.vehicleId ?? vehicles[0]?.id ?? "",
      seats: template?.seatsTotal ?? Math.min(3, vehicles[0]?.seats ?? 3),
      consumption: null,
      bookingMode: template?.bookingMode ?? "instant",
      luggage: template?.preferences.luggage ?? me.preferences.luggage,
      chattiness: template?.preferences.chattiness ?? me.preferences.chattiness,
      smoking: template?.preferences.smoking ?? me.preferences.smoking,
      pets: template?.preferences.pets ?? me.preferences.pets,
      music: template?.preferences.music ?? me.preferences.music,
      maxTwoBack: template?.preferences.maxTwoBack ?? false,
      note: template?.note ?? "",
    },
  });
  const values = useWatch({ control: form.control }) as TripValues;
  const vehicle = vehicles.find((item) => item.id === values.vehicleId);
  const complete = stops.every((stop) => stop.place);
  const last = stops.length - 1;

  const request = complete
    ? {
        stops: stops.map(toStopInput),
        seats: values.seats,
        consumption: values.consumption ?? vehicle?.consumption ?? null,
        priceCents: price,
      }
    : null;
  const preview = useQuery({
    queryKey: ["route-preview", request],
    queryFn: () =>
      api<Schemas["RoutePreviewResponse"]>("route/preview", { method: "POST", body: request }),
    enabled: Boolean(request) && step >= 1,
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
  });
  const routes = preview.data?.routes ?? [];
  const route = routes[Math.min(routeIndex, routes.length - 1)];
  const fullKey = `0-${last}`;
  const fullPrice = price ?? route?.suggestedPriceCents ?? 0;
  const segmentPrice = (key: string) =>
    key === fullKey ? fullPrice : (overrides[key] ?? route?.segmentPrices[key] ?? 0);

  function updateStop(index: number, patch: Partial<WizardStop>) {
    setStops((current) => current.map((s, i) => (i === index ? { ...s, ...patch } : s)));
    if ("place" in patch) {
      setOverrides({});
      setRouteIndex(0);
    }
  }

  async function mapClick(point: { lat: number; lng: number }) {
    const target = step === 0 ? stops.findIndex((s) => !s.place) : pinFor;
    if (target === null || target < 0) return;
    try {
      const { results } = await api<Schemas["GeocodeResponse"]>("geocode/reverse", { query: point });
      const item = results[0];
      const name = item?.name ?? `${point.lat.toFixed(4)}, ${point.lng.toFixed(4)}`;
      if (step === 0) {
        const place: PlaceValue = {
          ...point,
          name,
          placeId: item?.placeId ?? "",
          city: item?.city || name,
        };
        updateStop(target, { place });
      } else {
        updateStop(target, { meetingPoint: { ...point, name } });
        setPinFor(null);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : common("error"));
    }
  }

  const departure = values.date && values.time ? sofiaToIso(values.date, values.time) : null;

  function validate(index: number): string | null {
    switch (STEPS[index]) {
      case "route":
        return complete ? null : t("needPlaces");
      case "map":
        return route ? null : (preview.error?.message ?? common("loading"));
      case "time":
        if (!departure) return t("dateRequired");
        if (new Date(departure) <= new Date()) return t("departureInPast");
        return values.repeat && !values.weekdays.length ? t("weekdaysRequired") : null;
      case "seats":
        return vehicle && values.seats <= vehicle.seats ? null : t("vehicleRequired");
      case "price": {
        if (!route) return preview.error?.message ?? common("loading");
        const above = Object.entries(route.segmentCaps).find(([key, cap]) => segmentPrice(key) > cap);
        return above ? t("cap", { price: formatPrice(above[1]) }) : null;
      }
      default:
        return null;
    }
  }

  function go(target: number) {
    if (target > step) {
      const message = validate(step);
      if (message) return setProblem(message);
    }
    setProblem(null);
    setPinFor(null);
    setStep(target);
    // На тези стъпки се гледа картата, затова панелът ѝ прави място.
    if (STEPS[target] === "map" || STEPS[target] === "review") setDetent("half");
  }

  const publish = useMutation({
    mutationFn: (data: TripValues) =>
      api<Schemas["TripCreated"]>("trips", {
        method: "POST",
        body: {
          stops: stops.map(toStopInput),
          routeIndex,
          departureAt: departure,
          repeatWeekdays: data.repeat ? data.weekdays : [],
          vehicleId: data.vehicleId,
          seats: data.seats,
          priceCents: fullPrice,
          segmentPrices: overrides,
          bookingMode: data.bookingMode,
          luggage: data.luggage,
          preferences: {
            smoking: data.smoking,
            pets: data.pets,
            music: data.music,
            chattiness: data.chattiness,
            luggage: data.luggage,
            maxTwoBack: data.maxTwoBack,
          },
          note: data.note,
        },
      }),
    onSuccess: async ({ ids }) => {
      toast.success(t("published", { count: ids.length }));
      await client.invalidateQueries({ queryKey: ["my-trips"] });
      router.push(ids.length === 1 ? `/trips/${ids[0]}` : "/my-trips");
    },
  });

  // Кола, добавена от диалога, се избира автоматично.
  useEffect(() => {
    if (!form.getValues("vehicleId") && vehicles[0]) form.setValue("vehicleId", vehicles[0].id);
  }, [vehicles, form]);

  const markers: MapMarker[] = stops.flatMap((stop, i) => {
    const items: MapMarker[] = [];
    if (stop.place) {
      items.push({
        ...stop.place,
        kind: i === 0 ? "start" : i === last ? "end" : "stop",
        label: stop.place.name,
      });
    }
    if (stop.meetingPoint) {
      items.push({ ...stop.meetingPoint, kind: "meeting", label: stop.meetingPoint.name });
    }
    return items;
  });

  const stopLabel = (i: number) =>
    i === 0 ? search("from") : i === last ? search("to") : t("stop", { number: i });

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">
          {t("step", { current: step + 1, total: STEPS.length })} · {t(`steps.${STEPS[step]!}`)}
        </p>
        <div aria-hidden className="mt-2 flex gap-1">
          {STEPS.map((key, i) => (
            <span key={key} className={cn("h-1.5 flex-1 rounded-full", i <= step ? "bg-primary" : "bg-muted")} />
          ))}
        </div>
      </div>

      <Card className="space-y-4">
        {STEPS[step] === "route" && (
          <>
            {stops.map((stop, i) => (
              <div key={stop.key} className="flex items-start gap-2">
                <div className="flex-1">
                  <PlaceInput label={stopLabel(i)} value={stop.place} onChange={(place) => updateStop(i, { place })} />
                </div>
                {i > 0 && i < last && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="mt-6"
                    aria-label={t("removeStop")}
                    onClick={() => {
                      setStops((current) => current.filter((_, index) => index !== i));
                      setOverrides({});
                    }}
                  >
                    <Trash2 />
                  </Button>
                )}
              </div>
            ))}
            {stops.length < MAX_STOPS && (
              <Button
                variant="outline"
                onClick={() => {
                  setStops((current) => [...current.slice(0, -1), emptyStop(nextKey), current.at(-1)!]);
                  setNextKey((key) => key + 1);
                  setOverrides({});
                }}
              >
                <Plus />
                {t("addStop")}
              </Button>
            )}
            <RideMap markers={markers} onMapClick={mapClick} />
          </>
        )}

        {STEPS[step] === "map" && (
          <>
            {preview.isPending && <Skeleton className="h-6 w-1/2" />}
            {preview.error && <p className="text-sm text-destructive">{preview.error.message}</p>}
            {routes.length > 0 && (
              <fieldset className="space-y-1">
                <legend className="text-sm font-medium">{t("routes")}</legend>
                {routes.map((item, i) => (
                  <label key={item.geometry} className="flex cursor-pointer items-center gap-2 text-sm">
                    <input
                      type="radio"
                      name="route"
                      className="accent-[var(--primary)]"
                      checked={i === routeIndex}
                      onChange={() => setRouteIndex(i)}
                    />
                    {t("routeOption", {
                      number: i + 1,
                      distance: formatKm(item.distanceKm),
                      duration: formatDuration(item.durationMin),
                    })}
                  </label>
                ))}
              </fieldset>
            )}
            <RideMap
              routes={routes.map((item) => item.geometry)}
              active={routeIndex}
              markers={markers}
              onRouteSelect={setRouteIndex}
              onMapClick={mapClick}
            />
            <div className="space-y-2">
              <h2 className="text-sm font-medium">{t("meetingPoint")}</h2>
              <p className="text-xs text-muted-foreground">{t("meetingHint")}</p>
              {stops.map((stop, i) => (
                <div key={stop.key} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">
                    {stop.place?.name}
                    {stop.meetingPoint && ` — ${stop.meetingPoint.name}`}
                  </span>
                  <Button
                    size="sm"
                    variant={pinFor === i ? "default" : "outline"}
                    aria-pressed={pinFor === i}
                    onClick={() => {
                      setPinFor(pinFor === i ? null : i);
                      setDetent("half");
                    }}
                  >
                    <MapPin />
                    {t("setPin")}
                  </Button>
                  {stop.meetingPoint && (
                    <Button size="icon" variant="ghost" aria-label={t("removePin")} onClick={() => updateStop(i, { meetingPoint: null })}>
                      <X />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        {STEPS[step] === "time" && (
          <>
            <div className="grid gap-3 @lg:grid-cols-2">
              <Field label={t("departureDate")}>
                {(f) => <Input {...f} type="date" min={toSofiaInputs(new Date()).date} {...form.register("date")} />}
              </Field>
              <Field label={t("departureTime")}>
                {(f) => <Input {...f} type="time" {...form.register("time")} />}
              </Field>
            </div>
            <Checkbox label={t("repeat")} {...form.register("repeat")} />
            {values.repeat && (
              <fieldset className="space-y-2">
                <legend className="text-xs text-muted-foreground">{t("repeatHint")}</legend>
                <div className="flex flex-wrap gap-3">
                  {[0, 1, 2, 3, 4, 5, 6].map((day) => (
                    <Checkbox
                      key={day}
                      label={t(`weekdays.${day}` as "weekdays.0")}
                      checked={values.weekdays.includes(day)}
                      onChange={(e) =>
                        form.setValue(
                          "weekdays",
                          e.target.checked
                            ? [...values.weekdays, day].sort()
                            : values.weekdays.filter((d) => d !== day),
                        )
                      }
                    />
                  ))}
                </div>
              </fieldset>
            )}
          </>
        )}

        {STEPS[step] === "seats" && (
          <>
            {vehicles.length > 0 && (
              <Field label={t("vehicle")}>
                {(f) => (
                  <Select {...f} {...form.register("vehicleId")}>
                    {vehicles.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.make} {item.model} · {item.plate}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            )}
            <Button variant="outline" onClick={() => setVehicleDialog(true)}>
              <Plus />
              {profile("addVehicle")}
            </Button>
            <Field label={t("seats")}>
              {(f) => (
                <Select
                  {...f}
                  value={values.seats}
                  onChange={(e) => form.setValue("seats", Number(e.target.value))}
                >
                  {Array.from({ length: vehicle?.seats ?? 8 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </>
        )}

        {STEPS[step] === "price" && route && preview.data && (
          <>
            <div>
              <p className="font-semibold">
                {t("suggested", { price: formatPrice(route.suggestedPriceCents) })}
              </p>
              <p className="text-xs text-muted-foreground">
                {t("formula", {
                  fuel: preview.data.fuelPricePerLiter.toFixed(2),
                  consumption: preview.data.consumption,
                })}
              </p>
            </div>
            <Field label={t("consumption")}>
              {(f) => (
                <Input
                  {...f}
                  type="number"
                  step="0.1"
                  min={2}
                  max={30}
                  placeholder={String(preview.data!.consumption)}
                  {...form.register("consumption", {
                    setValueAs: (v) => (v === "" || v == null ? null : Number(v)),
                  })}
                />
              )}
            </Field>
            <Field label={t("price")} hint={t("cap", { price: formatPrice(route.priceCapCents) })}>
              {(f) => (
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    aria-label={t("price")}
                    className="flex-1 accent-[var(--primary)]"
                    min={0}
                    max={route.priceCapCents}
                    step={50}
                    value={fullPrice}
                    onChange={(e) => setPrice(Number(e.target.value))}
                  />
                  <Input
                    {...f}
                    type="number"
                    className="w-28"
                    step="0.5"
                    min={0}
                    max={route.priceCapCents / 100}
                    value={fullPrice / 100}
                    onChange={(e) => setPrice(Math.round(Number(e.target.value) * 100))}
                  />
                </div>
              )}
            </Field>
            {last > 1 && (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">{t("segments")}</legend>
                {Object.keys(route.segmentPrices)
                  .filter((key) => key !== fullKey)
                  .map((key) => {
                    const [a, b] = key.split("-").map(Number);
                    const label = `${stops[a!]?.place?.city} → ${stops[b!]?.place?.city}`;
                    return (
                      <label key={key} className="flex items-center justify-between gap-3 text-sm">
                        <span>{label}</span>
                        <Input
                          type="number"
                          step="0.5"
                          min={0}
                          max={(route.segmentCaps[key] ?? 0) / 100}
                          className="w-28"
                          value={segmentPrice(key) / 100}
                          onChange={(e) =>
                            setOverrides((current) => ({
                              ...current,
                              [key]: Math.round(Number(e.target.value) * 100),
                            }))
                          }
                        />
                      </label>
                    );
                  })}
              </fieldset>
            )}
          </>
        )}

        {STEPS[step] === "details" && (
          <>
            <Field label={t("bookingMode")}>
              {(f) => (
                <Select {...f} {...form.register("bookingMode")}>
                  <option value="instant">{tripT("instant")}</option>
                  <option value="manual">{tripT("manual")}</option>
                </Select>
              )}
            </Field>
            <div className="grid gap-3 @lg:grid-cols-2">
              <Field label={profile("luggage")}>
                {(f) => (
                  <Select {...f} {...form.register("luggage")}>
                    {(["small", "medium", "large"] as const).map((v) => (
                      <option key={v} value={v}>
                        {profile(`luggageValues.${v}`)}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label={profile("chattiness")}>
                {(f) => (
                  <Select {...f} {...form.register("chattiness")}>
                    {(["quiet", "normal", "chatty"] as const).map((v) => (
                      <option key={v} value={v}>
                        {profile(`chattinessValues.${v}`)}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </div>
            <div className="grid gap-2 @lg:grid-cols-2">
              <Checkbox label={profile("smoking")} {...form.register("smoking")} />
              <Checkbox label={profile("pets")} {...form.register("pets")} />
              <Checkbox label={profile("music")} {...form.register("music")} />
              <Checkbox label={t("maxTwoBack")} {...form.register("maxTwoBack")} />
            </div>
            <Field label={t("note")}>
              {(f) => <Textarea {...f} maxLength={1000} {...form.register("note")} />}
            </Field>
          </>
        )}

        {STEPS[step] === "review" && route && departure && (
          <>
            <RideMap routes={[route.geometry]} markers={markers} />
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted-foreground">{t("steps.route")}</dt>
              <dd>{stops.map((s) => s.place?.city).join(" → ")}</dd>
              <dt className="text-muted-foreground">{t("summaryWhen")}</dt>
              <dd>
                {formatDateTime(departure)}
                {values.repeat && (
                  <span className="block">
                    {t("summaryRepeat", {
                      days: values.weekdays.map((d) => t(`weekdays.${d}` as "weekdays.0")).join(", "),
                    })}
                  </span>
                )}
              </dd>
              <dt className="text-muted-foreground">{t("vehicle")}</dt>
              <dd>
                {vehicle?.make} {vehicle?.model} · {common("seats", { count: values.seats })}
              </dd>
              <dt className="text-muted-foreground">{t("summaryPrice")}</dt>
              <dd>
                {formatPrice(fullPrice)} {common("perPerson")}
              </dd>
              <dt className="text-muted-foreground">{t("bookingMode")}</dt>
              <dd>{tripT(values.bookingMode)}</dd>
            </dl>
          </>
        )}

        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
        <div className="flex justify-between border-t pt-3">
          <Button variant="ghost" disabled={step === 0} onClick={() => go(step - 1)}>
            {common("back")}
          </Button>
          {step < STEPS.length - 1 ? (
            <Button onClick={() => go(step + 1)}>{common("next")}</Button>
          ) : (
            <Button disabled={publish.isPending} onClick={form.handleSubmit((data) => publish.mutate(data))}>
              {t("publish")}
            </Button>
          )}
        </div>
      </Card>

      <Dialog open={vehicleDialog} onOpenChange={setVehicleDialog} title={profile("addVehicle")}>
        <VehicleForm
          uid={me.id}
          onSaved={(saved) => {
            form.setValue("vehicleId", saved.id);
            form.setValue("seats", Math.min(values.seats, saved.seats));
            setVehicleDialog(false);
          }}
        />
      </Dialog>
    </div>
  );
}

export function OnboardingNeeded() {
  const t = useTranslations("wizard");
  const profile = useTranslations("profile");
  return (
    <EmptyState
      title={t("onboardingFirst")}
      action={
        <Button asChild>
          <Link href="/onboarding?next=/trips/new">{profile("onboardingTitle")}</Link>
        </Button>
      }
    />
  );
}
