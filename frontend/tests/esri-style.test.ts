import type { StyleSpecification } from "maplibre-gl";
import { expect, test } from "vitest";

import { withoutSourceUrls } from "@/components/map/esri-style";

test("премахва url само когато източникът има tiles", () => {
  const style: StyleSpecification = {
    version: 8,
    layers: [],
    sources: {
      esri: { type: "vector", url: "https://x/VectorTileServer", tiles: ["https://x/{z}?token=k"], maxzoom: 16 },
      other: { type: "vector", url: "https://x/tiles.json" },
      route: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
    },
  };
  const { sources } = withoutSourceUrls(style);
  expect(sources.esri).toEqual({ type: "vector", tiles: ["https://x/{z}?token=k"], maxzoom: 16 });
  expect(sources.other).toEqual(style.sources.other);
  expect(sources.route).toEqual(style.sources.route);
});
