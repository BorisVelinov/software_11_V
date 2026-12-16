"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox, Field, Textarea } from "@/components/ui/field";
import { Card } from "@/components/ui/misc";
import { Dialog } from "@/components/ui/overlay";
import { api, type Schemas } from "@/lib/api-client";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

const TAGS = ["punctual", "safe_driving", "pleasant_talk", "clean_car", "polite"] as const;
const PASSENGER_TAGS = ["punctual", "pleasant_talk", "polite"] as const;

type Item = Schemas["PendingReview"];

function ReviewDialog({ item, onClose }: { item: Item; onClose: () => void }) {
  const t = useTranslations("reviews");
  const client = useQueryClient();
  const [stars, setStars] = useState(5);
  const [text, setText] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const send = useMutation({
    mutationFn: () =>
      api("reviews", { method: "POST", body: { bookingId: item.bookingId, stars, text, tags } }),
    onSuccess: async () => {
      toast.success(t("sent"));
      onClose();
      await client.invalidateQueries({ queryKey: ["pending-reviews"] });
    },
  });
  const available = item.role === "driver" ? TAGS : PASSENGER_TAGS;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={t("title", { name: item.targetName })} description={t("hint")}>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          send.mutate();
        }}
      >
        <div role="radiogroup" aria-label={t("stars")} className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={stars === n}
              aria-label={t("star", { count: n })}
              onClick={() => setStars(n)}
              className="rounded p-1"
            >
              <Star aria-hidden className={cn("size-8", n <= stars ? "fill-amber-400 text-amber-500" : "text-muted-foreground")} />
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-3">
          {available.map((tag) => (
            <Checkbox
              key={tag}
              label={t(`tags.${tag}`)}
              checked={tags.includes(tag)}
              onChange={(e) =>
                setTags(e.target.checked ? [...tags, tag] : tags.filter((x) => x !== tag))
              }
            />
          ))}
        </div>
        <Field label={t("text")}>
          {(f) => <Textarea {...f} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />}
        </Field>
        <Button type="submit" disabled={send.isPending}>
          {t("rate")}
        </Button>
      </form>
    </Dialog>
  );
}

export function PendingReviews() {
  const t = useTranslations("reviews");
  const [active, setActive] = useState<Item | null>(null);
  const { data } = useQuery({
    queryKey: ["pending-reviews"],
    queryFn: () => api<Schemas["PendingReviews"]>("reviews/pending"),
  });
  if (!data?.items.length) return null;

  return (
    <Card className="space-y-2 ring-2 ring-primary">
      <h2 className="font-semibold">{t("pending")}</h2>
      {data.items.map((item) => (
        <div key={item.bookingId} className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>
            {item.targetName} · {item.originCity} → {item.destinationCity} ·{" "}
            {formatDate(item.departureAt)}
          </span>
          <Button size="sm" onClick={() => setActive(item)}>
            {t("rate")}
          </Button>
        </div>
      ))}
      {active && <ReviewDialog item={active} onClose={() => setActive(null)} />}
    </Card>
  );
}
