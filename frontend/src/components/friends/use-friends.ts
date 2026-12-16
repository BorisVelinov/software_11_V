"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useMe } from "@/hooks/use-me";
import { api, type Schemas } from "@/lib/api-client";

export function useFriends() {
  const { data: me } = useMe();
  return useQuery({
    queryKey: ["friends"],
    queryFn: () => api<Schemas["FriendList"]>("friends"),
    enabled: Boolean(me),
    // Поканите идват от друг човек, затова списъкът се опреснява сам.
    refetchInterval: 60_000,
  });
}

/** POST праща или приема покана; DELETE премахва, отказва или оттегля. */
export function useFriendAction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, method }: { userId: string; method: "POST" | "DELETE" }) =>
      api(`friends/${encodeURIComponent(userId)}`, { method }),
    onSettled: () =>
      Promise.all(
        ["friends", "people", "profile"].map((key) =>
          client.invalidateQueries({ queryKey: [key] }),
        ),
      ),
  });
}
