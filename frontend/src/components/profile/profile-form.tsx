"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Avatar } from "@/components/ui/misc";
import type { Me } from "@/hooks/use-me";
import { api } from "@/lib/api-client";

import { PhotoInput } from "./photo-input";

const LANGUAGES = ["bg", "en", "de", "ru", "tr"] as const;

export function ProfileForm({ me, onSaved }: { me: Me; onSaved?: () => void }) {
  const t = useTranslations("profile");
  const common = useTranslations("common");
  const client = useQueryClient();
  const [photo, setPhoto] = useState(me.photoURL);

  const thisYear = new Date().getFullYear();
  const schema = z.object({
    displayName: z.string().trim().min(2).max(60),
    phone: z.string().trim().regex(/^\+?[0-9 ]{8,16}$/),
    city: z.string().trim().min(2).max(60),
    bio: z.string().max(500),
    birthYear: z.number().int().min(1920).max(thisYear - 14),
    languages: z.array(z.string()),
    smoking: z.boolean(),
    pets: z.boolean(),
    music: z.boolean(),
    chattiness: z.enum(["quiet", "normal", "chatty"]),
    luggage: z.enum(["small", "medium", "large"]),
  });
  type Values = z.infer<typeof schema>;

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      displayName: me.displayName,
      phone: me.phone,
      city: me.city,
      bio: me.bio,
      birthYear: me.birthYear ?? undefined,
      languages: me.languages,
      smoking: me.preferences.smoking,
      pets: me.preferences.pets,
      music: me.preferences.music,
      chattiness: me.preferences.chattiness,
      luggage: me.preferences.luggage,
    },
  });
  const languages = useWatch({ control: form.control, name: "languages" });

  const save = useMutation({
    mutationFn: ({ smoking, pets, music, chattiness, luggage, ...values }: Values) =>
      api<Me>("me", {
        method: "PUT",
        body: {
          ...values,
          photoURL: photo,
          preferences: { smoking, pets, music, chattiness, luggage },
        },
      }),
    onSuccess: (data) => {
      client.setQueryData(["me"], data);
      toast.success(common("saved"));
      onSaved?.();
    },
  });

  const errors = form.formState.errors;
  const invalid = (key: keyof Values) => (errors[key] ? t("fieldError") : undefined);

  return (
    <form noValidate onSubmit={form.handleSubmit((values) => save.mutate(values))} className="space-y-4">
      <div className="flex items-center gap-4">
        <Avatar src={photo} name={me.displayName || "?"} size={72} />
        <PhotoInput uid={me.id} prefix="avatar" label={t("changePhoto")} onUploaded={setPhoto} />
      </div>
      <div className="grid gap-4 @lg:grid-cols-2">
        <Field label={t("name")} error={invalid("displayName")}>
          {(f) => <Input {...f} autoComplete="name" {...form.register("displayName")} />}
        </Field>
        <Field label={t("phone")} hint={t("phoneHint")} error={invalid("phone")}>
          {(f) => <Input {...f} type="tel" autoComplete="tel" {...form.register("phone")} />}
        </Field>
        <Field label={t("city")} error={invalid("city")}>
          {(f) => <Input {...f} {...form.register("city")} />}
        </Field>
        <Field label={t("birthYear")} hint={t("birthYearHint")} error={invalid("birthYear")}>
          {(f) => (
            <Input {...f} type="number" inputMode="numeric" {...form.register("birthYear", { valueAsNumber: true })} />
          )}
        </Field>
      </div>
      <Field label={t("bio")} error={invalid("bio")}>
        {(f) => <Textarea {...f} {...form.register("bio")} />}
      </Field>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("languages")}</legend>
        <div className="flex flex-wrap gap-4">
          {LANGUAGES.map((code) => (
            <Checkbox
              key={code}
              label={t(`languageNames.${code}`)}
              checked={languages.includes(code)}
              onChange={(e) =>
                form.setValue(
                  "languages",
                  e.target.checked ? [...languages, code] : languages.filter((l) => l !== code),
                )
              }
            />
          ))}
        </div>
      </fieldset>
      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">{t("preferences")}</legend>
        <div className="flex flex-wrap gap-4">
          <Checkbox label={t("smoking")} {...form.register("smoking")} />
          <Checkbox label={t("pets")} {...form.register("pets")} />
          <Checkbox label={t("music")} {...form.register("music")} />
        </div>
        <div className="grid gap-4 @lg:grid-cols-2">
          <Field label={t("chattiness")}>
            {(f) => (
              <Select {...f} {...form.register("chattiness")}>
                {(["quiet", "normal", "chatty"] as const).map((v) => (
                  <option key={v} value={v}>
                    {t(`chattinessValues.${v}`)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t("luggage")}>
            {(f) => (
              <Select {...f} {...form.register("luggage")}>
                {(["small", "medium", "large"] as const).map((v) => (
                  <option key={v} value={v}>
                    {t(`luggageValues.${v}`)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
      </fieldset>
      <Button type="submit" disabled={save.isPending}>
        {common("save")}
      </Button>
    </form>
  );
}
