"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { RequireMe } from "@/components/auth/require-me";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Card, EmptyState, SkeletonList } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/overlay";
import { api, type Schemas } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";

type Config = Schemas["AppConfig-Output"];

function useModerate() {
  const common = useTranslations("common");
  return useMutation({
    mutationFn: ({ path, body }: { path: string; body: unknown }) =>
      api(`admin/${path}`, { method: "PATCH", body }),
    onSuccess: () => toast.success(common("saved")),
  });
}

function Stats() {
  const t = useTranslations("admin");
  const { data, error } = useQuery({
    queryKey: ["admin-stats"],
    queryFn: () => api<Schemas["AdminStats"]>("admin/stats"),
  });
  if (error) return <EmptyState title={error.message} />;
  if (!data) return <SkeletonList />;
  const tiles = [
    [t("users"), data.users],
    [t("trips"), data.trips],
    [t("bookings"), data.bookings],
    [t("openReports"), data.openReports],
  ] as const;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 @lg:grid-cols-4">
        {tiles.map(([label, value]) => (
          <Card key={label}>
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="text-3xl font-bold">{value}</p>
          </Card>
        ))}
      </div>
      <Card>
        <h2 className="mb-2 font-semibold">{t("topRoutes")}</h2>
        <ol className="list-inside list-decimal text-sm">
          {data.topRoutes.map((route) => (
            <li key={`${route.originCity}-${route.destinationCity}`}>
              {route.originCity} – {route.destinationCity}: {route.trips}
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}

function Reports() {
  const t = useTranslations("admin");
  const client = useQueryClient();
  const moderate = useModerate();
  const { data } = useQuery({
    queryKey: ["admin-reports"],
    queryFn: () => api<Schemas["ReportList"]>("admin/reports"),
  });
  if (!data) return <SkeletonList />;
  if (!data.items.length) return <EmptyState title={t("noReports")} />;

  const act = async (path: string, body: unknown) => {
    await moderate.mutateAsync({ path, body });
    await client.invalidateQueries({ queryKey: ["admin-reports"] });
  };

  return (
    <ul className="space-y-2">
      {data.items.map((report) => {
        const user = report.targetType === "user";
        return (
          <li key={report.id}>
            <Card className="space-y-2 text-sm">
              <p className="text-muted-foreground">{formatDateTime(report.createdAt)}</p>
              <p className="whitespace-pre-line">{report.reason}</p>
              <Link
                href={`/${user ? "u" : "trips"}/${report.targetId}`}
                className="block text-primary underline"
              >
                {t("open")}: {report.targetId}
              </Link>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() =>
                    void act(
                      `${user ? "users" : "trips"}/${report.targetId}`,
                      user ? { disabled: true } : { hidden: true },
                    )
                  }
                >
                  {t(user ? "blockUser" : "hideTrip")}
                </Button>
                <Button size="sm" onClick={() => void act(`reports/${report.id}`, { status: "resolved" })}>
                  {t("resolve")}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void act(`reports/${report.id}`, { status: "dismissed" })}
                >
                  {t("dismiss")}
                </Button>
              </div>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}

function Moderation() {
  const t = useTranslations("admin");
  const moderate = useModerate();
  const [tripId, setTripId] = useState("");
  const [userId, setUserId] = useState("");
  const trip = (hidden: boolean) =>
    moderate.mutate({ path: `trips/${encodeURIComponent(tripId.trim())}`, body: { hidden } });
  const user = (disabled: boolean) =>
    moderate.mutate({ path: `users/${encodeURIComponent(userId.trim())}`, body: { disabled } });

  return (
    <div className="grid gap-3 @lg:grid-cols-2">
      <Card className="space-y-2">
        <Field label={t("tripId")}>
          {(f) => <Input {...f} value={tripId} onChange={(e) => setTripId(e.target.value)} />}
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="destructive" disabled={!tripId.trim()} onClick={() => trip(true)}>
            {t("hideTrip")}
          </Button>
          <Button size="sm" variant="outline" disabled={!tripId.trim()} onClick={() => trip(false)}>
            {t("showTrip")}
          </Button>
        </div>
      </Card>
      <Card className="space-y-2">
        <Field label={t("userId")}>
          {(f) => <Input {...f} value={userId} onChange={(e) => setUserId(e.target.value)} />}
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="destructive" disabled={!userId.trim()} onClick={() => user(true)}>
            {t("blockUser")}
          </Button>
          <Button size="sm" variant="outline" disabled={!userId.trim()} onClick={() => user(false)}>
            {t("unblockUser")}
          </Button>
        </div>
      </Card>
    </div>
  );
}

function ConfigForm({ initial }: { initial: Config }) {
  const t = useTranslations("admin");
  const common = useTranslations("common");
  const [config, setConfig] = useState(initial);
  const save = useMutation({
    mutationFn: () => api<Config>("admin/config", { method: "PUT", body: config }),
    onSuccess: () => toast.success(common("saved")),
  });
  const fields = [
    ["fuelPricePerLiter", "fuelPrice", "0.01"],
    ["defaultConsumption", "consumption", "0.1"],
    ["priceCapMultiplier", "capMultiplier", "0.1"],
    ["defaultRadiusKm", "radius", "1"],
  ] as const;

  return (
    <Card>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        {fields.map(([key, label, step]) => (
          <Field key={key} label={t(label)}>
            {(f) => (
              <Input
                {...f}
                type="number"
                step={step}
                required
                value={config[key]}
                onChange={(e) => setConfig({ ...config, [key]: Number(e.target.value) })}
              />
            )}
          </Field>
        ))}
        <Button type="submit" disabled={save.isPending}>
          {common("save")}
        </Button>
      </form>
    </Card>
  );
}

function ConfigTab() {
  const { data } = useQuery({ queryKey: ["admin-config"], queryFn: () => api<Config>("admin/config") });
  return data ? <ConfigForm initial={data} /> : <SkeletonList />;
}

export default function AdminPage() {
  const t = useTranslations("admin");
  return (
    <RequireMe>
      {(me) =>
        me.isAdmin ? (
          <div className="mx-auto max-w-3xl space-y-4">
            <h1 className="text-2xl font-bold">{t("title")}</h1>
            <Tabs defaultValue="stats" className="space-y-3">
              <TabsList>
                <TabsTrigger value="stats">{t("stats")}</TabsTrigger>
                <TabsTrigger value="reports">{t("reports")}</TabsTrigger>
                <TabsTrigger value="moderation">{t("moderation")}</TabsTrigger>
                <TabsTrigger value="config">{t("config")}</TabsTrigger>
              </TabsList>
              <TabsContent value="stats">
                <Stats />
              </TabsContent>
              <TabsContent value="reports">
                <Reports />
              </TabsContent>
              <TabsContent value="moderation">
                <Moderation />
              </TabsContent>
              <TabsContent value="config">
                <ConfigTab />
              </TabsContent>
            </Tabs>
          </div>
        ) : (
          <EmptyState title={t("forbidden")} />
        )
      }
    </RequireMe>
  );
}
