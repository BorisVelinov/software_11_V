"use client";

import type { FeatureCollection } from "geojson";
import maplibregl, {
  type GeoJSONSource,
  type Map as MaplibreMap,
} from "maplibre-gl";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { BULGARIA_BOUNDS } from "@/config/app";
import { decodePolyline, type LngLat } from "@/lib/geo";
import { cn } from "@/lib/utils";

import { withoutSourceUrls } from "./esri-style";

export interface MapMarker {
  lat: number;
  lng: number;
  kind: "start" | "end" | "stop" | "pickup" | "dropoff" | "meeting";
  label?: string;
}

export interface RideMapProps {
  /** Encoded polyline на всеки маршрут; active е основният. */
  routes?: string[];
  active?: number;
  /** Участъкът на пътника, в различен цвят. */
  highlight?: LngLat[];
  markers?: MapMarker[];
  onMapClick?: (point: { lat: number; lng: number }) => void;
  onRouteSelect?: (index: number) => void;
  className?: string;
}

const API_KEY = process.env.NEXT_PUBLIC_ARCGIS_API_KEY;
const STYLE_BASE =
  "https://basemapstyles-api.arcgis.com/arcgis/rest/services/styles/v2/styles";

/** Esri Basemap Styles Service v2; сателитът е с граници, пътища и имена на населени места. */
const STYLES = {
  satellite: "arcgis/imagery",
  streets: "arcgis/navigation",
  night: "arcgis/navigation-night",
} as const;

function styleUrl(key: keyof typeof STYLES) {
  const params = new URLSearchParams({ token: API_KEY ?? "", language: "bg" });
  return `${STYLE_BASE}/${STYLES[key]}?${params}`;
}

function applyStyle(map: MaplibreMap, key: keyof typeof STYLES) {
  map.setStyle(styleUrl(key), { transformStyle: (_previous, next) => withoutSourceUrls(next) });
}

const COLORS: Record<MapMarker["kind"], string> = {
  start: "#16a34a",
  end: "#dc2626",
  stop: "#ffffff",
  pickup: "#f59e0b",
  dropoff: "#a855f7",
  meeting: "#0ea5e9",
};

function markerElement(kind: MapMarker["kind"], label?: string) {
  const element = document.createElement("div");
  const size = kind === "stop" ? 12 : 18;
  const border = kind === "stop" ? "#1d4ed8" : "#ffffff";
  element.style.cssText = `width:${size}px;height:${size}px;border-radius:50%;background:${COLORS[kind]};border:3px solid ${border};box-shadow:0 1px 4px rgba(0,0,0,.5)`;
  if (label) element.title = label;
  return element;
}

function collection(
  lines: { coordinates: LngLat[]; index: number }[],
): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: lines
      .filter((line) => line.coordinates.length > 1)
      .map((line) => ({
        type: "Feature",
        properties: { index: line.index },
        geometry: { type: "LineString", coordinates: line.coordinates },
      })),
  };
}

function addLayers(map: MaplibreMap) {
  const line = (id: string, source: string, color: string, width: number) =>
    map.addLayer({
      id,
      type: "line",
      source,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": color, "line-width": width },
    });
  for (const source of ["alternatives", "route", "highlight"]) {
    if (!map.getSource(source))
      map.addSource(source, { type: "geojson", data: collection([]) });
  }
  if (map.getLayer("route")) return;
  line("alternatives", "alternatives", "#94a3b8", 6);
  line("route-casing", "route", "#ffffff", 9);
  line("route", "route", "#2563eb", 5);
  line("highlight", "highlight", "#f59e0b", 5);
}

export default function RideMapInner(props: RideMapProps) {
  const t = useTranslations("map");
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MaplibreMap | null>(null);
  const markerRefs = useRef<maplibregl.Marker[]>([]);
  const latest = useRef(props);
  const fitted = useRef("");
  const [style, setStyle] = useState<keyof typeof STYLES>("satellite");
  const [styleVersion, setStyleVersion] = useState(0);

  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    if (!API_KEY || !container.current) return;
    const [west, south, east, north] = BULGARIA_BOUNDS;
    const map = new maplibregl.Map({
      container: container.current,
      bounds: BULGARIA_BOUNDS,
      maxBounds: [
        [west - 2, south - 1.5],
        [east + 2, north + 1.5],
      ],
      attributionControl: {
        compact: true,
        customAttribution: "Powered by Esri",
      },
    });
    map.addControl(new maplibregl.NavigationControl(), "top-right");
    map.addControl(
      new maplibregl.GeolocateControl({ trackUserLocation: false }),
      "top-right",
    );
    map.addControl(new maplibregl.FullscreenControl(), "top-right");
    map.addControl(
      new maplibregl.ScaleControl({ unit: "metric" }),
      "bottom-left",
    );
    map.on("style.load", () => {
      addLayers(map);
      setStyleVersion((value) => value + 1);
    });
    applyStyle(map, "satellite");
    map.on("click", (event) => {
      const { onRouteSelect, onMapClick } = latest.current;
      const hit = map.getLayer("alternatives")
        ? map.queryRenderedFeatures(event.point, {
            layers: ["alternatives"],
          })[0]
        : undefined;
      if (hit && onRouteSelect) onRouteSelect(Number(hit.properties?.index));
      else onMapClick?.({ lat: event.lngLat.lat, lng: event.lngLat.lng });
    });
    mapRef.current = map;
    return () => {
      markerRefs.current = [];
      mapRef.current = null;
      fitted.current = "";
      map.remove();
    };
  }, []);

  const { routes, active = 0, highlight, markers } = props;
  const dataKey = JSON.stringify([routes, active, highlight, markers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleVersion) return;
    const current = latest.current;
    const lines = (current.routes ?? []).map((encoded, index) => ({
      coordinates: decodePolyline(encoded),
      index,
    }));
    const set = (id: string, data: FeatureCollection) =>
      (map.getSource(id) as GeoJSONSource | undefined)?.setData(data);
    set("route", collection(lines.filter((line) => line.index === active)));
    set(
      "alternatives",
      collection(lines.filter((line) => line.index !== active)),
    );
    set(
      "highlight",
      collection([{ coordinates: current.highlight ?? [], index: 0 }]),
    );

    markerRefs.current.forEach((marker) => marker.remove());
    markerRefs.current = (current.markers ?? []).map((item) =>
      new maplibregl.Marker({ element: markerElement(item.kind, item.label) })
        .setLngLat([item.lng, item.lat])
        .addTo(map),
    );

    const points: LngLat[] = [
      ...lines.flatMap((line) => line.coordinates),
      ...(current.markers ?? []).map((m): LngLat => [m.lng, m.lat]),
    ];
    const fitKey = JSON.stringify([current.routes, current.markers?.length]);
    if (points.length && fitKey !== fitted.current) {
      fitted.current = fitKey;
      const bounds = points.reduce(
        (box, point) => box.extend(point),
        new maplibregl.LngLatBounds(points[0], points[0]),
      );
      map.fitBounds(bounds, { padding: 50, maxZoom: 12, duration: 600 });
    }
  }, [dataKey, active, styleVersion]);

  if (!API_KEY) {
    return (
      <div
        className={cn(
          "flex min-h-64 items-center justify-center rounded-xl border bg-muted p-4 text-center text-sm text-muted-foreground",
          props.className,
        )}
      >
        {t("missing")}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative min-h-64 overflow-hidden rounded-xl border",
        props.className,
      )}
    >
      {/* MapLibre налага position: relative на своя контейнер, затова absolute е на външния. */}
      <div className="absolute inset-0">
        <div ref={container} aria-label={t("label")} role="region" className="size-full" />
      </div>
      <div
        role="group"
        aria-label={t("style")}
        className="absolute top-2 left-2 z-10 flex gap-1 rounded-lg bg-card/95 p-1 shadow"
      >
        {(Object.keys(STYLES) as (keyof typeof STYLES)[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={style === key}
            onClick={() => {
              if (key === style) return;
              setStyle(key);
              if (mapRef.current) applyStyle(mapRef.current, key);
            }}
            className={cn(
              "rounded px-2 py-1 text-xs font-medium",
              style === key
                ? "bg-primary text-primary-foreground"
                : "hover:bg-muted",
            )}
          >
            {t(key)}
          </button>
        ))}
      </div>
    </div>
  );
}
