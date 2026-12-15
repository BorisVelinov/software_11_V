"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import { api, ApiError, type Schemas } from "@/lib/api-client";
import { supabase } from "@/lib/supabase/client";

export type Me = Schemas["Me"];

/** Профилът на влезлия потребител; null, ако не е влязъл. */
export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      try {
        return await api<Me>("me");
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: 5 * 60_000,
  });
}

export function useSignOut() {
  const client = useQueryClient();
  return useCallback(async () => {
    await supabase()?.auth.signOut();
    client.clear();
    // Пълно презареждане, за да се изчисти всичко в паметта.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/");
  }, [client]);
}
