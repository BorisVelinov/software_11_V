"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, Skeleton } from "@/components/ui/misc";
import { supabase } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

import { finishLogin } from "./finish";

/**
 * Supabase връща тук с ?code=… (PKCE) след Google, потвърждение на имейл или линк
 * за нова парола. Клиентът сам разменя кода за сесия при инициализация.
 */
export function CallbackView() {
  const t = useTranslations("auth");
  const router = useRouter();
  const params = useSearchParams();
  const client = useQueryClient();
  const [exchangeFailed, setExchangeFailed] = useState(false);
  // Supabase връща ?error=… при отказан вход или изтекъл линк.
  const failed = exchangeFailed || !isSupabaseConfigured || params.has("error");

  useEffect(() => {
    const auth = supabase()?.auth;
    if (!auth || params.has("error")) return;
    auth
      .getSession()
      .then(({ data }) => {
        if (!data.session) throw new Error("no_session");
        return finishLogin(router, client, params.get("next"));
      })
      .catch(() => setExchangeFailed(true));
  }, [client, params, router]);

  if (!failed) return <Skeleton className="mx-auto h-40 max-w-sm" />;
  return (
    <Card className="mx-auto max-w-sm space-y-4 p-6 text-center">
      <p role="alert">{t("callbackFailed")}</p>
      <Button asChild>
        <Link href="/login">{t("signIn")}</Link>
      </Button>
    </Card>
  );
}
