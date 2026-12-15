import type { Metadata } from "next";
import { getMessages, getTranslations } from "next-intl/server";

import { appConfig } from "@/config/app";

export type ContentKey = "howItWorks" | "safety" | "terms" | "privacy" | "contacts";

export async function contentMetadata(page: ContentKey): Promise<Metadata> {
  const t = await getTranslations("pages");
  return { title: t(`${page}.title`) };
}

export async function ContentPage({ page }: { page: ContentKey }) {
  const messages = await getMessages();
  const content = (
    messages.pages as Record<ContentKey, { title: string; sections: { heading: string; body: string }[] }>
  )[page];
  const fill = (text: string) =>
    text.replaceAll("{app}", appConfig.name).replaceAll("{email}", appConfig.contactEmail);

  return (
    <article className="mx-auto max-w-2xl space-y-5">
      <h1 className="text-3xl font-bold">{content.title}</h1>
      {content.sections.map((section) => (
        <section key={section.heading} className="space-y-1">
          <h2 className="text-lg font-semibold">{section.heading}</h2>
          <p className="text-muted-foreground">{fill(section.body)}</p>
        </section>
      ))}
    </article>
  );
}
