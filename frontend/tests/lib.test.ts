import { describe, expect, it } from "vitest";

import { parseRouteSlug } from "@/config/cities";
import { queryString } from "@/lib/api-client";
import { formatDateTime, formatPrice, sofiaToIso, toSofiaInputs } from "@/lib/format";
import { decodePolyline, sliceLine } from "@/lib/geo";
import { safeNext } from "@/lib/utils";

describe("format", () => {
  it("показва дати на български в софийско време", () => {
    expect(formatDateTime("2026-12-14T07:45:00Z")).toBe("пн, 14 дек, 09:45");
  });

  it("обръща местно време към ISO и обратно, и при лятно време", () => {
    expect(new Date(sofiaToIso("2026-12-14", "09:45")).toISOString()).toBe("2026-12-14T07:45:00.000Z");
    expect(new Date(sofiaToIso("2027-07-01", "09:45")).toISOString()).toBe("2027-07-01T06:45:00.000Z");
    expect(toSofiaInputs("2026-12-14T07:45:00Z")).toEqual({ date: "2026-12-14", time: "09:45" });
  });

  it("форматира евроцентове", () => {
    expect(formatPrice(1250)).toMatch(/12,50\s€/);
  });
});

describe("geo", () => {
  it("декодира polyline и изрязва участък", () => {
    const line = decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
    expect(line[0]).toEqual([-120.2, 38.5]);
    expect(sliceLine(line, line[1]!, line[2]!)).toHaveLength(2);
    expect(sliceLine(line, line[2]!, line[0]!)).toEqual([]);
  });
});

describe("навигация и заявки", () => {
  it("приема само вътрешни пътища след вход", () => {
    expect(safeNext("/my-trips")).toBe("/my-trips");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("https://evil.example")).toBe("/");
  });

  it("пропуска празните параметри", () => {
    expect(queryString({ a: 1, b: "", c: false, d: undefined })).toBe("?a=1");
  });

  it("разпознава популярни направления", () => {
    expect(parseRouteSlug("stara-zagora-burgas")?.map((c) => c.name)).toEqual(["Стара Загора", "Бургас"]);
    expect(parseRouteSlug("sofia-sofia")).toBeNull();
  });
});
