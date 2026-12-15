import type { Metadata } from "next";

import { PublicProfile } from "@/components/profile/public-profile";
import type { Schemas } from "@/lib/api-client";
import { serverGet } from "@/lib/server-api";

interface Props {
  params: Promise<{ userId: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { userId } = await params;
  const profile = await serverGet<Schemas["PublicProfile"]>(`users/${encodeURIComponent(userId)}`);
  return { title: profile?.displayName, robots: { index: false } };
}

export default async function ProfilePage({ params }: Props) {
  const { userId } = await params;
  return <PublicProfile userId={userId} />;
}
