"use client";

import { useTranslations } from "next-intl";
import { Suspense } from "react";

import { RequireMe } from "@/components/auth/require-me";
import { MessagesView } from "@/components/chat/messages-view";
import { SkeletonList } from "@/components/ui/misc";

export default function MessagesPage() {
  const t = useTranslations("messages");
  return (
    <RequireMe>
      {() => (
        <div className="space-y-4">
          <h1 className="text-2xl font-bold">{t("title")}</h1>
          <Suspense fallback={<SkeletonList />}>
            <MessagesView />
          </Suspense>
        </div>
      )}
    </RequireMe>
  );
}
