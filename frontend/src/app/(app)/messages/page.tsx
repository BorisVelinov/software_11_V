"use client";

import { UserPlus } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Suspense } from "react";

import { RequireMe } from "@/components/auth/require-me";
import { MessagesView } from "@/components/chat/messages-view";
import { useFriends } from "@/components/friends/use-friends";
import { Button } from "@/components/ui/button";
import { Badge, SkeletonList } from "@/components/ui/misc";

function FriendsLink() {
  const t = useTranslations("friends");
  const waiting = useFriends().data?.incoming.length ?? 0;
  return (
    <Button asChild variant="outline" size="sm">
      <Link href="/friends">
        <UserPlus />
        {t("title")}
        {waiting > 0 && (
          <Badge tone="primary" aria-label={t("waiting", { count: waiting })}>
            {waiting}
          </Badge>
        )}
      </Link>
    </Button>
  );
}

export default function MessagesPage() {
  const t = useTranslations("messages");
  return (
    <RequireMe>
      {() => (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-2xl font-bold">{t("title")}</h1>
            <FriendsLink />
          </div>
          <Suspense fallback={<SkeletonList />}>
            <MessagesView />
          </Suspense>
        </div>
      )}
    </RequireMe>
  );
}
