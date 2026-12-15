"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { isAuthError } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Card } from "@/components/ui/misc";
import { appConfig } from "@/config/app";
import { ApiError } from "@/lib/api-client";
import { supabase } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { safeNext } from "@/lib/utils";

import { callbackUrl, finishLogin } from "./finish";

const ERROR_CODES = [
  "invalid_credentials",
  "user_already_exists",
  "email_exists",
  "weak_password",
  "email_not_confirmed",
  "over_request_rate_limit",
  "over_email_send_rate_limit",
  "email_address_not_authorized",
  "email_address_invalid",
  "signup_disabled",
  "network",
] as const;

export function errorCode(error: unknown): string {
  if (!isAuthError(error)) return "";
  if (error.name === "AuthRetryableFetchError") return "network";
  return error.code ?? "";
}

export function LoginView() {
  const t = useTranslations("auth");
  const common = useTranslations("common");
  const router = useRouter();
  const params = useSearchParams();
  const client = useQueryClient();
  const next = safeNext(params.get("next"));
  const [mode, setMode] = useState<"in" | "up">("in");
  const [busy, setBusy] = useState(false);

  const schema = z.object({
    email: z.email(t("invalidEmail")),
    password: z.string().min(8, t("shortPassword")),
  });
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "" },
  });

  function fail(error: unknown) {
    if (error instanceof ApiError) return void toast.error(error.message);
    const code = errorCode(error);
    const known = ERROR_CODES.find((item) => item === code);
    toast.error(t(`errors.${known ?? "default"}`));
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  }

  function google() {
    const auth = supabase()?.auth;
    if (!auth) return;
    void run(async () => {
      const { error } = await auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: callbackUrl(next) },
      });
      if (error) throw error;
      // Браузърът отива към Google; бутонът остава неактивен до пренасочването.
      setBusy(true);
    });
  }

  const submit = form.handleSubmit(({ email, password }) => {
    const auth = supabase()?.auth;
    if (!auth) return;
    return run(async () => {
      if (mode === "up") {
        const { data, error } = await auth.signUp({
          email,
          password,
          options: { emailRedirectTo: callbackUrl(next) },
        });
        if (error) throw error;
        // При включено потвърждение на имейла сесия има едва след линка в писмото.
        if (!data.session) return void toast.success(t("confirmSent"), { duration: 10_000 });
      } else {
        const { error } = await auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      await finishLogin(router, client, next);
    });
  });

  function reset() {
    const auth = supabase()?.auth;
    const email = form.getValues("email");
    if (!email) return void form.setError("email", { message: t("emailRequired") });
    if (!auth) return;
    void run(async () => {
      const { error } = await auth.resetPasswordForEmail(email, {
        redirectTo: callbackUrl("/auth/new-password"),
      });
      if (error) throw error;
      toast.success(t("resetSent"));
    });
  }

  const { errors } = form.formState;

  return (
    <Card className="mx-auto max-w-sm space-y-4 p-6">
      <div className="space-y-1 text-center">
        <h1 className="text-2xl font-bold">{t("title", { app: appConfig.name })}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>
      {!isSupabaseConfigured && (
        <p role="alert" className="rounded-lg bg-muted p-3 text-sm">
          {common("configMissing")}
        </p>
      )}
      <Button size="lg" className="w-full" onClick={google} disabled={busy || !isSupabaseConfigured}>
        <span aria-hidden className="font-bold">
          G
        </span>
        {t("google")}
      </Button>
      <p className="text-center text-xs text-muted-foreground">{t("or")}</p>
      <form onSubmit={submit} noValidate className="space-y-3">
        <Field label={t("email")} error={errors.email?.message}>
          {(field) => <Input {...field} type="email" autoComplete="email" {...form.register("email")} />}
        </Field>
        <Field label={t("password")} error={errors.password?.message}>
          {(field) => (
            <Input
              {...field}
              type="password"
              autoComplete={mode === "up" ? "new-password" : "current-password"}
              {...form.register("password")}
            />
          )}
        </Field>
        <Button type="submit" variant="outline" className="w-full" disabled={busy || !isSupabaseConfigured}>
          {t(mode === "in" ? "signIn" : "signUp")}
        </Button>
      </form>
      <div className="flex flex-col items-center gap-1">
        <Button variant="link" size="sm" onClick={() => setMode(mode === "in" ? "up" : "in")}>
          {t(mode === "in" ? "toSignUp" : "toSignIn")}
        </Button>
        {mode === "in" && (
          <Button variant="link" size="sm" onClick={reset}>
            {t("reset")}
          </Button>
        )}
      </div>
    </Card>
  );
}
