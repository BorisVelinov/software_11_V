"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";

import { Input } from "@/components/ui/field";
import { api, type Schemas } from "@/lib/api-client";
import { cn } from "@/lib/utils";

export interface PlaceValue {
  name: string;
  lat: number;
  lng: number;
  placeId: string;
  city: string;
}

interface Props {
  label: string;
  value: PlaceValue | null;
  onChange: (value: PlaceValue | null) => void;
  error?: string;
}

/** Подсказки през FastAPI (/api/geocode), само за България; координатите идват след избор. */
export function PlaceInput({ label, value, onChange, error }: Props) {
  const t = useTranslations("search");
  const id = useId();
  const [text, setText] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [term, setTerm] = useState("");
  const [pickError, setPickError] = useState<string | null>(null);
  // Писане след избор отменя закъснял отговор.
  const request = useRef(0);
  const shown = text ?? value?.name ?? "";

  useEffect(() => {
    const timer = setTimeout(() => setTerm((text ?? "").trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);

  const {
    data,
    isFetched,
    error: failure,
  } = useQuery({
    queryKey: ["geocode", term],
    queryFn: () => api<Schemas["AddressHintsResponse"]>("geocode", { query: { q: term } }),
    enabled: term.length >= 2,
    staleTime: 60 * 60_000,
  });
  const results = term.length >= 2 ? (data?.results ?? []) : [];

  async function pick(hint: Schemas["AddressHint"]) {
    const current = ++request.current;
    setText(hint.text);
    setOpen(false);
    setPickError(null);
    try {
      const item = await api<Schemas["PlaceSuggestion"]>("geocode/resolve", {
        query: { text: hint.text, key: hint.magicKey },
      });
      if (current !== request.current) return;
      onChange({
        name: item.name,
        lat: item.lat,
        lng: item.lng,
        placeId: item.placeId,
        city: item.city || item.name,
      });
      setText(null);
      setTerm("");
    } catch (reason) {
      if (current === request.current) {
        setPickError(reason instanceof Error ? reason.message : t("noSuggestions"));
      }
    }
  }

  return (
    <div data-wide className="relative space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <Input
        id={id}
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls={`${id}-list`}
        aria-invalid={Boolean(error)}
        aria-autocomplete="list"
        autoComplete="off"
        placeholder={t("placeholder")}
        value={shown}
        onChange={(event) => {
          request.current += 1;
          setPickError(null);
          setText(event.target.value);
          setOpen(true);
          setHighlight(0);
          if (value) onChange(null);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (!open || !results.length) return;
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setHighlight((i) => (i + 1) % results.length);
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setHighlight((i) => (i - 1 + results.length) % results.length);
          } else if (event.key === "Enter") {
            event.preventDefault();
            const item = results[highlight];
            if (item) void pick(item);
          } else if (event.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {(pickError || error || failure) && (
        <p className="text-xs text-destructive">{pickError ?? error ?? failure?.message}</p>
      )}
      {open && term.length >= 2 && isFetched && !failure && (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="absolute z-30 max-h-64 w-full overflow-y-auto rounded-xl border bg-card shadow-lg"
        >
          {results.length === 0 && (
            <li className="px-3 py-2 text-sm text-muted-foreground">{t("noSuggestions")}</li>
          )}
          {results.map((item, index) => (
            <li
              key={item.magicKey}
              role="option"
              aria-selected={index === highlight}
              // mousedown, за да не изпревари blur на полето
              onMouseDown={(event) => {
                event.preventDefault();
                void pick(item);
              }}
              className={cn("cursor-pointer px-3 py-2 text-sm", index === highlight && "bg-muted")}
            >
              <span className="font-medium">{item.text.split(", ")[0]}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {item.text.split(", ").slice(1).join(", ")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
