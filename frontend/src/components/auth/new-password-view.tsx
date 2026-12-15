"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Card } from "@/components/ui/misc";
import { supabase } from "@/lib/supabase/client";

import { errorCode } from "./login-view";

/** Стъпка след линка „Забравена парола“: потребителят вече има сесия от линка. */
export function NewPasswordView() {
  const t = useTranslations("auth");
  const router = useRouter();
  const schema = z.object({ password: z.string().min(8, t("shortPassword")) });
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { password: "" },
  });

  const submit = form.handleSubmit(async ({ password }) => {
    const auth = supabase()?.auth;
    if (!auth) return;
    const { error } = await auth.updateUser({ password });
    if (error) {
      const code = errorCode(error);
      toast.error(t(code === "weak_password" || code === "same_password" ? `errors.${code}` : "errors.default"));
      return;
    }
    toast.success(t("passwordSaved"));
    router.replace("/");
  });

  return (
    <Card className="mx-auto max-w-sm space-y-4 p-6">
      <h1 className="text-center text-2xl font-bold">{t("newPasswordTitle")}</h1>
      <form onSubmit={submit} noValidate className="space-y-3">
        <Field label={t("newPassword")} error={form.formState.errors.password?.message}>
          {(field) => (
            <Input {...field} type="password" autoComplete="new-password" {...form.register("password")} />
          )}
        </Field>
        <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
          {t("savePassword")}
        </Button>
      </form>
    </Card>
  );
}
