import { describe, expect, it } from "vitest";

import { camelKey, fromRow } from "@/lib/supabase/rows";

describe("редове от Supabase", () => {
  it("преименува колоните в camelCase", () => {
    expect(camelKey("last_message_at")).toBe("lastMessageAt");
    expect(camelKey("id")).toBe("id");
  });

  it("не пипа вложените jsonb обекти", () => {
    const row = fromRow<Record<string, unknown>>({
      participant_ids: ["a"],
      participants: { a: { photoURL: "", name: "Ана" } },
      unread: { "8f8e-uid": 2 },
    });
    expect(row).toEqual({
      participantIds: ["a"],
      participants: { a: { photoURL: "", name: "Ана" } },
      unread: { "8f8e-uid": 2 },
    });
  });
});
