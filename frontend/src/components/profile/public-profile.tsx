"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Camera, Car, Mail, Phone } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { FriendActions } from "@/components/friends/friend-actions";
import { ReportButton } from "@/components/trip/report-button";
import { Button } from "@/components/ui/button";
import { Avatar, Badge, Card, EmptyState, SkeletonList, Stars } from "@/components/ui/misc";
import { useMe } from "@/hooks/use-me";
import { api, type Schemas } from "@/lib/api-client";
import { formatDate, formatMonthYear } from "@/lib/format";

export function PublicProfile({ userId }: { userId: string }) {
  const t = useTranslations("profile");
  const tags = useTranslations("reviews.tags");
  const common = useTranslations("common");
  const client = useQueryClient();
  const { data: me } = useMe();
  const { data, isPending, error } = useQuery({
    queryKey: ["profile", userId],
    queryFn: () => api<Schemas["PublicProfile"]>(`users/${userId}`),
  });
  const block = useMutation({
    mutationFn: (blocked: boolean) =>
      api(`users/${userId}/block`, { method: blocked ? "POST" : "DELETE" }),
    onSuccess: async (_, blocked) => {
      toast.success(t(blocked ? "blocked" : "unblocked"));
      // Блокирането прекратява и приятелството.
      await Promise.all(
        [["profile", userId], ["friends"]].map((queryKey) =>
          client.invalidateQueries({ queryKey }),
        ),
      );
    },
  });

  if (isPending) return <SkeletonList />;
  if (error) return <EmptyState title={error.message} />;

  const badges = [
    data.badges.email && { icon: Mail, label: t("badges.email") },
    data.badges.phone && { icon: Phone, label: t("badges.phone") },
    data.badges.photo && { icon: Camera, label: t("badges.photo") },
  ].filter((item) => !!item);

  const ratings = [
    [t("asDriver"), data.ratingAsDriver],
    [t("asPassenger"), data.ratingAsPassenger],
  ] as const;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center gap-4">
          <Avatar src={data.photoURL} name={data.displayName || "?"} size={88} />
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold">{data.displayName}</h1>
            <p className="text-sm text-muted-foreground">
              {data.city && `${data.city} · `}
              {t("memberSince", { date: formatMonthYear(data.memberSince) })}
            </p>
            <div className="mt-1 flex flex-wrap gap-1">
              {badges.map(({ icon: Icon, label }) => (
                <Badge key={label}>
                  <Icon aria-hidden />
                  {label}
                </Badge>
              ))}
            </div>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-3 text-sm @lg:grid-cols-4">
          {ratings.map(([label, rating]) => (
            <div key={label}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd>
                {rating.count ? (
                  <>
                    <Stars value={rating.avg} />
                    <span className="block text-xs">
                      {rating.avg.toFixed(1)} · {t("ratingCount", { count: rating.count })}
                    </span>
                  </>
                ) : (
                  t("noRating")
                )}
              </dd>
            </div>
          ))}
          <div>
            <dt className="text-muted-foreground">{t("tripsCompleted")}</dt>
            <dd className="text-lg font-semibold">{data.tripsCompleted}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t("cancellationRate")}</dt>
            <dd className="text-lg font-semibold">{Math.round(data.cancellationRate * 100)}%</dd>
          </div>
        </dl>
        {data.bio && (
          <div>
            <h2 className="font-semibold">{t("about")}</h2>
            <p className="text-sm whitespace-pre-line">{data.bio}</p>
          </div>
        )}
        <p className="text-sm text-muted-foreground">
          {t("speaks")}:{" "}
          {data.languages
            .map((code) => (t.has(`languageNames.${code}`) ? t(`languageNames.${code}` as "languageNames.bg") : code))
            .join(", ")}
        </p>
        <div className="flex flex-wrap gap-1">
          {data.preferences.smoking && <Badge>{t("smoking")}</Badge>}
          {data.preferences.pets && <Badge>{t("pets")}</Badge>}
          {data.preferences.music && <Badge>{t("music")}</Badge>}
          <Badge>{t(`chattinessValues.${data.preferences.chattiness}`)}</Badge>
          <Badge>
            {t("luggage")}: {t(`luggageValues.${data.preferences.luggage}`)}
          </Badge>
        </div>
        {me && me.id !== userId && (
          <div className="space-y-2 border-t pt-3">
            {!data.blockedByMe && (
              <FriendActions userId={userId} name={data.displayName} state={data.friendship} />
            )}
            <div className="flex gap-2">
              <ReportButton type="user" id={userId} />
              <Button
                variant="ghost"
                size="sm"
                disabled={block.isPending}
                onClick={() => block.mutate(!data.blockedByMe)}
              >
                <Ban />
                {t(data.blockedByMe ? "unblock" : "block")}
              </Button>
            </div>
          </div>
        )}
      </Card>

      {data.vehicles.length > 0 && (
        <Card className="space-y-2">
          <h2 className="text-lg font-semibold">{t("car")}</h2>
          {data.vehicles.map((v) => (
            <div key={v.id} className="flex items-center gap-3 text-sm">
              {v.photoURL ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={v.photoURL} alt={`${v.make} ${v.model}`} className="h-14 w-20 rounded object-cover" />
              ) : (
                <Car aria-hidden className="size-6 text-muted-foreground" />
              )}
              <span>
                {v.make} {v.model} · {v.color} · {v.year} · {common("seats", { count: v.seats })}
              </span>
            </div>
          ))}
        </Card>
      )}

      <Card className="space-y-3">
        <h2 className="text-lg font-semibold">{t("reviews")}</h2>
        {data.reviews.length === 0 && (
          <p className="text-sm text-muted-foreground">{t("noReviews")}</p>
        )}
        {data.reviews.map((review) => (
          <article key={review.id} className="space-y-1 border-t pt-3 first:border-0 first:pt-0">
            <p className="flex flex-wrap items-center gap-2 text-sm">
              <Stars value={review.stars} />
              <span className="font-medium">{review.authorName}</span>
              <span className="text-muted-foreground">
                {t(review.role === "driver" ? "asDriver" : "asPassenger")} ·{" "}
                {formatDate(review.createdAt)}
              </span>
            </p>
            {review.text && <p className="text-sm">{review.text}</p>}
            <div className="flex flex-wrap gap-1">
              {review.tags.map((tag) => (
                <Badge key={tag}>{tags(tag as "punctual")}</Badge>
              ))}
            </div>
          </article>
        ))}
      </Card>
    </div>
  );
}
