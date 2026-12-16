import { describe, expect, it } from "vitest";

import { mergeMessages } from "@/components/chat/use-thread";
import type { Schemas } from "@/lib/api-client";

const message = (id: string, minute: number, readBy: string[] = []) =>
  ({
    id,
    senderId: "ana",
    text: id,
    createdAt: new Date(Date.UTC(2026, 0, 1, 10, minute)).toISOString(),
    readBy,
  }) as Schemas["Message"];

describe("mergeMessages", () => {
  it("пази старите съобщения, когато излязат от последната страница", () => {
    const merged = mergeMessages([message("a", 1), message("b", 2)], [message("c", 3), message("b", 2)]);
    expect(merged.map((item) => item.id)).toEqual(["a", "b", "c"]);
  });

  it("взима по-новата версия на същото съобщение", () => {
    const [merged] = mergeMessages([message("a", 1)], [message("a", 1, ["boris"])]);
    expect(merged?.readBy).toEqual(["boris"]);
  });
});
