import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { CallbackView } from "@/components/auth/callback-view";
import { Skeleton } from "@/components/ui/misc";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("common");
  return { title: t("login"), robots: { index: false } };
}

export default function AuthCallbackPage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-40 max-w-sm" />}>
      <CallbackView />
    </Suspense>
  );
}
