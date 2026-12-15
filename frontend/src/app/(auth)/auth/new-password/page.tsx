import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { NewPasswordView } from "@/components/auth/new-password-view";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("newPasswordTitle"), robots: { index: false } };
}

export default function NewPasswordPage() {
  return <NewPasswordView />;
}
