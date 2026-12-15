import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { LoginView } from "@/components/auth/login-view";
import { Skeleton } from "@/components/ui/misc";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("common");
  return { title: t("login"), robots: { index: false } };
}

export default function LoginPage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-sm" />}>
      <LoginView />
    </Suspense>
  );
}
