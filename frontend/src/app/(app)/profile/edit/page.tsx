"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { RequireMe } from "@/components/auth/require-me";
import { ProfileForm } from "@/components/profile/profile-form";
import { VehicleForm } from "@/components/profile/vehicle-form";
import { Button } from "@/components/ui/button";
import { Card, SkeletonList } from "@/components/ui/misc";
import { Dialog } from "@/components/ui/overlay";
import { useSignOut, type Me } from "@/hooks/use-me";
import { api, type Schemas } from "@/lib/api-client";

type Vehicle = Schemas["Vehicle"];

function Vehicles({ me }: { me: Me }) {
  const t = useTranslations("profile");
  const common = useTranslations("common");
  const client = useQueryClient();
  const [editing, setEditing] = useState<Vehicle | "new" | null>(null);
  const { data, isPending } = useQuery({
    queryKey: ["vehicles"],
    queryFn: () => api<Vehicle[]>("me/vehicles"),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`me/vehicles/${id}`, { method: "DELETE" }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["vehicles"] }),
  });

  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-semibold">{t("vehicles")}</h2>
      {isPending && <SkeletonList count={1} />}
      {data?.length === 0 && <p className="text-sm text-muted-foreground">{t("noVehicles")}</p>}
      <ul className="space-y-2">
        {data?.map((vehicle) => (
          <li key={vehicle.id} className="flex items-center gap-3 rounded-lg border p-2">
            <span className="flex-1 text-sm">
              <span className="font-medium">
                {vehicle.make} {vehicle.model}
              </span>{" "}
              · {vehicle.color} · {vehicle.year} · {vehicle.plate}
            </span>
            <Button variant="ghost" size="icon" aria-label={common("edit")} onClick={() => setEditing(vehicle)}>
              <Pencil />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={common("delete")}
              disabled={remove.isPending}
              onClick={() => remove.mutate(vehicle.id)}
            >
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
      <Button variant="outline" onClick={() => setEditing("new")}>
        <Plus />
        {t("addVehicle")}
      </Button>
      <Dialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        title={t("addVehicle")}
      >
        <VehicleForm
          uid={me.id}
          vehicle={editing === "new" || !editing ? undefined : editing}
          onSaved={() => setEditing(null)}
        />
      </Dialog>
    </Card>
  );
}

function SavedSearches() {
  const t = useTranslations("profile");
  const common = useTranslations("common");
  const client = useQueryClient();
  const { data } = useQuery({
    queryKey: ["saved-searches"],
    queryFn: () => api<Schemas["SavedSearchList"]>("saved-searches"),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`saved-searches/${id}`, { method: "DELETE" }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["saved-searches"] }),
  });

  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-semibold">{t("savedSearches")}</h2>
      {data?.items.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("noSavedSearches")}</p>
      )}
      <ul className="space-y-2">
        {data?.items.map((item) => (
          <li key={item.id} className="flex items-center gap-3 rounded-lg border p-2 text-sm">
            <span className="flex-1">
              {item.from.name} → {item.to.name}
              {item.date ? ` · ${item.date}` : ""} · {item.radiusKm} км
            </span>
            <Button variant="ghost" size="icon" aria-label={common("delete")} onClick={() => remove.mutate(item.id)}>
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function DeleteAccount() {
  const t = useTranslations("profile");
  const common = useTranslations("common");
  const signOut = useSignOut();
  const [open, setOpen] = useState(false);
  const remove = useMutation({
    mutationFn: () => api("me", { method: "DELETE" }),
    onSuccess: () => signOut(),
  });

  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-semibold">{t("deleteAccount")}</h2>
      <p className="text-sm text-muted-foreground">{t("deleteWarning")}</p>
      <Button variant="destructive" onClick={() => setOpen(true)}>
        {t("deleteAccount")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title={t("deleteAccount")} description={t("deleteWarning")}>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            {common("cancel")}
          </Button>
          <Button variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate()}>
            {t("deleteConfirm")}
          </Button>
        </div>
      </Dialog>
    </Card>
  );
}

export default function EditProfilePage() {
  const t = useTranslations("profile");
  const nav = useTranslations("nav");
  const signOut = useSignOut();

  return (
    <RequireMe>
      {(me) => (
        <div className="mx-auto max-w-2xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-2xl font-bold">{t("editTitle")}</h1>
            <div className="flex gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href={`/u/${me.id}`}>{nav("profile")}</Link>
              </Button>
              <Button variant="ghost" size="sm" onClick={signOut}>
                {nav("logout")}
              </Button>
            </div>
          </div>
          <Card>
            <ProfileForm me={me} />
          </Card>
          <Vehicles me={me} />
          <SavedSearches />
          <DeleteAccount />
        </div>
      )}
    </RequireMe>
  );
}
