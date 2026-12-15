import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { SearchView } from "@/components/search/search-view";
import { SkeletonList } from "@/components/ui/misc";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("search");
  return { title: t("title") };
}

export default function SearchPage() {
  return (
    <Suspense fallback={<SkeletonList />}>
      <SearchView />
    </Suspense>
  );
}
