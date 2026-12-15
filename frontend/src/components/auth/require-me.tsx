"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { EmptyState, SkeletonList } from "@/components/ui/misc";
import { useMe, type Me } from "@/hooks/use-me";

/** Показва съдържанието само за влязъл потребител (бисквитката може да е изтекла). */
export function RequireMe({ children }: { children: (me: Me) => ReactNode }) {
  const t = useTranslations("common");
  const path = usePathname();
  const { data: me, isPending, error, refetch } = useMe();

  if (isPending) return <SkeletonList />;
  if (error) {
    return (
      <EmptyState
        title={t("error")}
        text={error.message}
        action={<Button onClick={() => refetch()}>{t("retry")}</Button>}
      />
    );
  }
  if (!me) {
    return (
      <EmptyState
        title={t("loginRequired")}
        action={
          <Button asChild>
            <Link href={`/login?next=${encodeURIComponent(path)}`}>{t("login")}</Link>
          </Button>
        }
      />
    );
  }
  return children(me);
}
