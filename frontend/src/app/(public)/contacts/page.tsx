import type { Metadata } from "next";

import { contentMetadata, ContentPage } from "@/components/layout/content-page";

export function generateMetadata(): Promise<Metadata> {
  return contentMetadata("contacts");
}

export default function Page() {
  return <ContentPage page="contacts" />;
}
