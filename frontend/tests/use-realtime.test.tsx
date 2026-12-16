import { createClient } from "@supabase/supabase-js";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useRealtime } from "@/hooks/use-realtime";

/** Истински клиент на Supabase, но със сокет, който никога не се свързва. */
class SilentSocket {
  readyState = 0;
  send() {}
  close() {}
}
const client = createClient("http://localhost:1", "test-key", {
  auth: { persistSession: false },
  realtime: { transport: SilentSocket as never },
});
vi.mock("@/lib/supabase/client", () => ({ supabase: () => client }));

const spec = () => ({
  table: "notifications" as const,
  load: async () => ({ data: [{ id: "n1" }], error: null }),
});

describe("useRealtime", () => {
  afterEach(cleanup);

  it("позволява два компонента да следят едно и също", async () => {
    const first = renderHook(() => useRealtime<{ id: string }>("nav-notif:ana", spec));
    const second = renderHook(() => useRealtime<{ id: string }>("nav-notif:ana", spec));
    await waitFor(() => expect(second.result.current).toEqual([{ id: "n1" }]));

    // Затварянето на единия не спира другия.
    second.unmount();
    expect(client.getChannels().length).toBeGreaterThan(0);
    expect(first.result.current).toEqual([{ id: "n1" }]);
  });
});
