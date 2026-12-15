"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { RequireMe } from "@/components/auth/require-me";
import { ProfileForm } from "@/components/profile/profile-form";
import { Card } from "@/components/ui/misc";
import { safeNext } from "@/lib/utils";

export default function OnboardingPage() {
  const t = useTranslations("profile");
  const router = useRouter();

  return (
    <RequireMe>
      {(me) => (
        <Card className="mx-auto max-w-2xl space-y-4 p-6">
          <div>
            <h1 className="text-2xl font-bold">{t("onboardingTitle")}</h1>
            <p className="text-sm text-muted-foreground">{t("onboardingSubtitle")}</p>
          </div>
          <ProfileForm
            me={me}
            onSaved={() =>
              router.replace(safeNext(new URLSearchParams(window.location.search).get("next")))
            }
          />
        </Card>
      )}
    </RequireMe>
  );
}
