"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { api, type Schemas } from "@/lib/api-client";

import { PhotoInput } from "./photo-input";

interface Props {
  uid: string;
  vehicle?: Schemas["Vehicle"];
  onSaved: (vehicle: Schemas["Vehicle"]) => void;
}

export function VehicleForm({ uid, vehicle, onSaved }: Props) {
  const t = useTranslations("vehicle");
  const common = useTranslations("common");
  const profile = useTranslations("profile");
  const client = useQueryClient();
  const [photo, setPhoto] = useState(vehicle?.photoURL ?? "");

  const schema = z.object({
    make: z.string().trim().min(1).max(40),
    model: z.string().trim().min(1).max(40),
    color: z.string().trim().min(1).max(30),
    year: z.number().int().min(1970).max(new Date().getFullYear() + 1),
    seats: z.number().int().min(1).max(8),
    plate: z.string().trim().min(4).max(12),
    consumption: z.number().min(2).max(30).nullable(),
  });
  type Values = z.infer<typeof schema>;

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      make: vehicle?.make ?? "",
      model: vehicle?.model ?? "",
      color: vehicle?.color ?? "",
      year: vehicle?.year,
      seats: vehicle?.seats ?? 4,
      plate: vehicle?.plate ?? "",
      consumption: vehicle?.consumption ?? null,
    },
  });

  const save = useMutation({
    mutationFn: (values: Values) =>
      api<Schemas["Vehicle"]>(vehicle ? `me/vehicles/${vehicle.id}` : "me/vehicles", {
        method: vehicle ? "PUT" : "POST",
        body: { ...values, photoURL: photo },
      }),
    onSuccess: async (saved) => {
      await client.invalidateQueries({ queryKey: ["vehicles"] });
      onSaved(saved);
    },
  });

  const errors = form.formState.errors;
  const invalid = (key: keyof Values) => (errors[key] ? profile("fieldError") : undefined);
  const text = (key: "make" | "model" | "color" | "plate") => (
    <Field label={t(key)} hint={key === "plate" ? t("plateHint") : undefined} error={invalid(key)}>
      {(f) => <Input {...f} {...form.register(key)} />}
    </Field>
  );
  const optionalNumber = (value: unknown) => (value === "" || value == null ? null : Number(value));

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.stopPropagation();
        void form.handleSubmit((values) => save.mutate(values))(event);
      }}
      className="space-y-3"
    >
      <div className="grid grid-cols-2 gap-3">
        {text("make")}
        {text("model")}
        {text("color")}
        <Field label={t("year")} error={invalid("year")}>
          {(f) => <Input {...f} type="number" {...form.register("year", { valueAsNumber: true })} />}
        </Field>
        <Field label={t("seats")} error={invalid("seats")}>
          {(f) => <Input {...f} type="number" {...form.register("seats", { valueAsNumber: true })} />}
        </Field>
        <Field label={t("consumption")} error={invalid("consumption")}>
          {(f) => (
            <Input {...f} type="number" step="0.1" {...form.register("consumption", { setValueAs: optionalNumber })} />
          )}
        </Field>
      </div>
      {text("plate")}
      <div className="flex items-center gap-3">
        {photo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt={t("photo")} className="h-14 w-20 rounded object-cover" />
        )}
        <PhotoInput uid={uid} prefix="car" label={t("photo")} onUploaded={setPhoto} />
      </div>
      <Button type="submit" disabled={save.isPending}>
        {common("save")}
      </Button>
    </form>
  );
}
