"use client";

import { RequireMe } from "@/components/auth/require-me";
import { FriendsView } from "@/components/friends/friends-view";

export default function FriendsPage() {
  return <RequireMe>{() => <FriendsView />}</RequireMe>;
}
