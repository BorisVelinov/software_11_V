"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { toSofiaInputs } from "@/lib/format";

import { PlaceInput } from "./place-input";
import { emptySearch, searchHref, type SearchValues } from "./search-href";

export function SearchForm({ initial = emptySearch }: { initial?: SearchValues }) {
  const t = useTranslations("search");
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [submitted, setSubmitted] = useState(false);
  const set = (patch: Partial<SearchValues>) => setValues((current) => ({ ...current, ...patch }));

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setSubmitted(true);
        if (values.from && values.to) router.push(searchHref(values));
      }}
      className="grid gap-3 rounded-xl border bg-card p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-[1fr_1fr_11rem_7rem_auto] lg:items-start"
    >
      <PlaceInput
        label={t("from")}
        value={values.from}
        onChange={(from) => set({ from })}
        error={submitted && !values.from ? t("pickPlace") : undefined}
      />
      <PlaceInput
        label={t("to")}
        value={values.to}
        onChange={(to) => set({ to })}
        error={submitted && !values.to ? t("pickPlace") : undefined}
      />
      <Field label={t("date")}>
        {(field) => (
          <Input
            {...field}
            type="date"
            min={toSofiaInputs(new Date()).date}
            value={values.date}
            onChange={(event) => set({ date: event.target.value })}
          />
        )}
      </Field>
      <Field label={t("passengers")}>
        {(field) => (
          <Select
            {...field}
            value={values.seats}
            onChange={(event) => set({ seats: Number(event.target.value) })}
          >
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Button type="submit" size="lg" className="lg:mt-6 lg:h-10">
        <Search />
        {t("submit")}
      </Button>
    </form>
  );
}
