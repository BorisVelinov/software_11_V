"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";

import { api, type Schemas } from "@/lib/api-client";

export function useOpenChat() {
  const router = useRouter();
  return useMutation({
    mutationFn: (
      body:
        | { tripId: string; type?: "direct" | "group"; otherUserId?: string }
        | { type: "friend"; otherUserId: string },
    ) =>
      api<Schemas["ConversationCreated"]>("conversations", { method: "POST", body }),
    onSuccess: ({ id }) => router.push(`/messages?c=${encodeURIComponent(id)}`),
  });
}
