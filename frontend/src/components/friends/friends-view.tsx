"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Field, Input } from "@/components/ui/field";
import { Avatar, Card, EmptyState, SkeletonList } from "@/components/ui/misc";
import { api, type Schemas } from "@/lib/api-client";

import { FriendActions } from "./friend-actions";
import { useFriends } from "./use-friends";

type Person = Schemas["Person"];

function People({ items }: { items: Person[] }) {
  return (
    <Card className="divide-y p-0">
      {items.map((person) => (
        <div key={person.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <Link href={`/u/${person.id}`} className="flex min-w-0 flex-1 basis-40 items-center gap-3">
            <Avatar src={person.photoURL} name={person.name || "?"} size={44} />
            <span className="min-w-0">
              <span className="block truncate font-semibold">{person.name}</span>
              <span className="block truncate text-sm text-muted-foreground">{person.city}</span>
            </span>
          </Link>
          <FriendActions userId={person.id} name={person.name} state={person.friendship} />
        </div>
      ))}
    </Card>
  );
}

function Search({ term }: { term: string }) {
  const t = useTranslations("friends");
  const { data, isPending, error } = useQuery({
    queryKey: ["people", term],
    queryFn: () => api<Schemas["People"]>("friends/search", { query: { q: term } }),
    placeholderData: keepPreviousData,
  });
  if (isPending) return <SkeletonList count={2} />;
  if (error) return <p className="text-sm text-destructive">{error.message}</p>;
  if (!data.items.length) {
    return <p className="text-muted-foreground">{t("notFound", { name: term })}</p>;
  }
  return <People items={data.items} />;
}

function Lists() {
  const t = useTranslations("friends");
  const { data, isPending, error } = useFriends();
  if (isPending) return <SkeletonList count={2} />;
  if (error) return <EmptyState title={error.message} />;

  const sections = [
    [t("incoming"), data.incoming],
    [t("friends"), data.friends],
    [t("outgoing"), data.outgoing],
  ] as const;
  if (sections.every(([, items]) => !items.length)) {
    return <EmptyState title={t("empty")} text={t("emptyHint")} />;
  }
  return sections.map(
    ([title, items]) =>
      items.length > 0 && (
        <section key={title} className="space-y-2">
          <h2 className="text-lg font-semibold">{title}</h2>
          <People items={items} />
        </section>
      ),
  );
}

export function FriendsView() {
  const t = useTranslations("friends");
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setTerm(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <Field label={t("search")}>
        {(field) => (
          <Input
            {...field}
            type="search"
            autoComplete="off"
            maxLength={254}
            placeholder={t("placeholder")}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        )}
      </Field>
      {term.length >= 2 ? <Search term={term} /> : <Lists />}
    </div>
  );
}
