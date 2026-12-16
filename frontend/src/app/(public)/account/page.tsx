import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { AccountView } from "@/components/profile/account-view";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("profile"), robots: { index: false } };
}

export default function AccountPage() {
  return <AccountView />;
}
