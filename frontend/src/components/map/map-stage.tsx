"use client";

import type { FeatureCollection } from "geojson";
import { Check, Layers, LocateFixed, Minus, Plus } from "lucide-react";
import maplibregl, {
  type GeoJSONSource,
  type Map as MaplibreMap,
  type PaddingOptions,
} from "maplibre-gl";
import { useTranslations } from "next-intl";
import { DropdownMenu } from "radix-ui";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { Glass } from "@/components/shell/glass";
import { useIsMobile, useShell } from "@/components/shell/shell-context";
import { BULGARIA_BOUNDS } from "@/config/app";
import { decodePolyline, type LngLat } from "@/lib/geo";

import { withoutSourceUrls } from "./esri-style";
import { EMPTY_MAP, mapStore, type MapMarker, type MapPin, type MapStyle } from "./map-store";

const API_KEY = process.env.NEXT_PUBLIC_ARCGIS_API_KEY;
const STYLE_BASE =
  "https://basemapstyles-api.arcgis.com/arcgis/rest/services/styles/v2/styles";

/** Esri Basemap Styles Service v2; сателитът е с граници, пътища и имена на населени места. */
const STYLES: Record<MapStyle, string> = {
  satellite: "arcgis/imagery",
  streets: "arcgis/navigation",
  night: "arcgis/navigation-night",
};
const STYLE_KEYS = Object.keys(STYLES) as MapStyle[];

/** Наклон на камерата в 3D изгледа, в градуси. */
const TILT = 42;

function applyStyle(map: MaplibreMap, key: MapStyle) {
  const params = new URLSearchParams({ token: API_KEY ?? "", language: "bg" });
  map.setStyle(`${STYLE_BASE}/${STYLES[key]}?${params}`, {
    transformStyle: (_previous, next) => withoutSourceUrls(next),
  });
}

const COLORS: Record<MapMarker["kind"], string> = {
  start: "#16a34a",
  end: "#dc2626",
  stop: "#ffffff",
  pickup: "#f59e0b",
  dropoff: "#a855f7",
  meeting: "#0ea5e9",
};

function markerElement({ kind, label }: MapMarker) {
  const element = document.createElement("div");
  const size = kind === "stop" ? 12 : 18;
  const border = kind === "stop" ? "#0a5bd0" : "#ffffff";
  element.style.cssText = `width:${size}px;height:${size}px;border-radius:50%;background:${COLORS[kind]};border:3px solid ${border};box-shadow:0 1px 4px rgba(0,0,0,.5)`;
  if (label) {
    element.title = label;
    element.setAttribute("aria-label", label);
  }
  return element;
}

function pinElement(pin: MapPin) {
  const element = document.createElement("div");
  element.setAttribute("role", "img");
  element.className = "sign sign-pin";
  element.setAttribute("aria-label", `${pin.title}, ${pin.text}`);
  const title = document.createElement("small");
  title.textContent = pin.title;
  element.append(title, pin.text);
  return element;
}

function collection(lines: { coordinates: LngLat[]; index: number }[]): FeatureCollection {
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
    if (!map.getSource(source)) map.addSource(source, { type: "geojson", data: collection([]) });
  }
  if (map.getLayer("route")) return;
  line("alternatives-casing", "alternatives", "#0b2b52", 7);
  line("alternatives", "alternatives", "#a9cdf7", 4);
  line("route-casing", "route", "#ffffff", 9);
  line("route", "route", "#0a78f0", 5);
  line("highlight", "highlight", "#ffb020", 5);
}

/** Отстоянията до частта от екрана, която не е закрита от панела и навигацията. */
function visiblePadding(covered: boolean): PaddingOptions {
  const { innerWidth: width, innerHeight: height } = window;
  if (width < 768) {
    return { top: 80, left: 20, right: 28, bottom: covered ? height * 0.6 + 24 : 200 };
  }
  const panel = document.querySelector<HTMLElement>(".sheet")?.offsetWidth ?? 384;
  const left = covered ? Math.min(panel, width * 0.45) + 64 : 64;
  // Горе са контролите, вдясно навигацията: и табелата с цената трябва да се събере.
  return { top: 150, bottom: 56, right: 190, left };
}

function fit(map: MaplibreMap, bounds: maplibregl.LngLatBounds, covered: boolean) {
  map.fitBounds(bounds, { padding: visiblePadding(covered), maxZoom: 12, duration: 1100 });
}

/** Единствената карта: стои под всичко и показва каквото публикува текущият екран. */
export default function MapStage() {
  const t = useTranslations("map");
  const { detent, collapsed, mapStyle, setMapStyle } = useShell();
  const mobile = useIsMobile();
  const props = useSyncExternalStore(mapStore.subscribe, mapStore.get, () => EMPTY_MAP);
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MaplibreMap | null>(null);
  const locator = useRef<maplibregl.GeolocateControl | null>(null);
  const markerRefs = useRef<maplibregl.Marker[]>([]);
  const latest = useRef(props);
  const covered = useRef(true);
  const fitted = useRef("");
  /** Последно показаните граници; null, след като потребителят сам премести картата. */
  const framed = useRef<maplibregl.LngLatBounds | null>(null);
  const locateFailed = useRef("");
  const [tilted, setTilted] = useState(true);
  const [styleVersion, setStyleVersion] = useState(0);

  useEffect(() => {
    latest.current = props;
    covered.current = window.innerWidth < 768 ? detent !== "peek" : !collapsed;
    locateFailed.current = t("locateFailed");
  });

  useEffect(() => {
    if (!API_KEY || !container.current) return;
    const [west, south, east, north] = BULGARIA_BOUNDS;
    const map = new maplibregl.Map({
      container: container.current,
      bounds: BULGARIA_BOUNDS,
      fitBoundsOptions: { padding: visiblePadding(covered.current) },
      // С запас, за да се събере цялата страна и на тесен екран.
      maxBounds: [
        [west - 22, south - 14],
        [east + 22, north + 14],
      ],
      pitch: TILT,
      attributionControl: false,
    });
    map.addControl(
      new maplibregl.AttributionControl({ compact: true, customAttribution: "Powered by Esri" }),
      "top-left",
    );
    const geolocate = new maplibregl.GeolocateControl({ trackUserLocation: false });
    geolocate.on("error", () => toast.error(locateFailed.current));
    map.addControl(geolocate, "top-left");
    locator.current = geolocate;
    map.on("style.load", () => {
      addLayers(map);
      setStyleVersion((value) => value + 1);
    });
    for (const type of ["dragstart", "zoomstart"] as const) {
      map.on(type, (event) => {
        if (event.originalEvent) framed.current = null;
      });
    }
    map.on("resize", () => {
      if (framed.current) fit(map, framed.current, covered.current);
    });
    framed.current = new maplibregl.LngLatBounds(BULGARIA_BOUNDS);
    map.on("pitchend", () => setTilted(map.getPitch() > 5));
    map.on("click", (event) => {
      const { onRouteSelect, onMapClick } = latest.current;
      const { x, y } = event.point;
      const hit = map.getLayer("alternatives")
        ? map.queryRenderedFeatures(
            [
              [x - 8, y - 8],
              [x + 8, y + 8],
            ],
            { layers: ["alternatives"] },
          )[0]
        : undefined;
      if (hit && onRouteSelect) onRouteSelect(Number(hit.properties?.index));
      else onMapClick?.({ lat: event.lngLat.lat, lng: event.lngLat.lng });
    });
    mapRef.current = map;
    return () => {
      markerRefs.current = [];
      mapRef.current = null;
      locator.current = null;
      fitted.current = "";
      map.remove();
    };
  }, []);

  useEffect(() => {
    if (mapRef.current) applyStyle(mapRef.current, mapStyle);
  }, [mapStyle]);

  const { routes, active = 0, highlight, markers, pins, overview } = props;
  const dataKey = JSON.stringify([routes, active, highlight, markers, pins]);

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
    set("alternatives", collection(lines.filter((line) => line.index !== active)));
    set("highlight", collection([{ coordinates: current.highlight ?? [], index: 0 }]));

    const dots = current.markers ?? [];
    const signs = current.pins ?? [];
    markerRefs.current.forEach((marker) => marker.remove());
    markerRefs.current = [
      ...dots.map((item) =>
        new maplibregl.Marker({ element: markerElement(item) }).setLngLat([item.lng, item.lat]),
      ),
      ...signs.map((pin) =>
        new maplibregl.Marker({
          element: pinElement(pin),
          anchor: "bottom",
          // Над точката на спирката, а не върху нея.
          offset: [0, -18],
        }).setLngLat([pin.lng, pin.lat]),
      ),
    ];
    markerRefs.current.forEach((marker) => marker.addTo(map));

    const points: LngLat[] = [
      ...lines.flatMap((line) => line.coordinates),
      ...[...dots, ...signs].map((item): LngLat => [item.lng, item.lat]),
    ];
    const fitKey = current.overview
      ? "overview"
      : points.length
        ? JSON.stringify([current.routes, dots.length, signs.length])
        : "";
    if (fitKey && fitKey !== fitted.current) {
      const bounds = current.overview
        ? new maplibregl.LngLatBounds(BULGARIA_BOUNDS)
        : points.reduce(
            (box, point) => box.extend(point),
            new maplibregl.LngLatBounds(points[0], points[0]),
          );
      framed.current = bounds;
      fit(map, bounds, covered.current);
    }
    fitted.current = fitKey;
  }, [dataKey, active, overview, styleVersion]);

  // Панелът закри или откри част от картата: маршрутът се намества в свободното място.
  useEffect(() => {
    if (mapRef.current && framed.current && detent !== "full") {
      fit(mapRef.current, framed.current, covered.current);
    }
  }, [detent, collapsed]);

  // Надписът с източниците се свива до бутон „i“, за да не закрива картата.
  useEffect(() => {
    const timer = setTimeout(() => {
      const credits = container.current?.querySelector(".maplibregl-ctrl-attrib");
      credits?.classList.remove("maplibregl-compact-show");
      credits?.removeAttribute("open");
    }, 6000);
    return () => clearTimeout(timer);
  }, []);

  if (!API_KEY) {
    return (
      <p className="fixed inset-0 grid place-items-center bg-muted p-8 text-center text-sm text-muted-foreground">
        {t("missing")}
      </p>
    );
  }

  return (
    <>
      <div className="fixed inset-0 bg-[#1b2420]">
        <div ref={container} aria-label={t("label")} role="region" className="size-full" />
      </div>
      <div
        role="group"
        aria-label={t("controls")}
        data-detent={detent}
        // Контролите винаги са над картата, дори когато навигацията е над отворения лист.
        data-tone={mapStyle === "streets" ? "light" : "dark"}
        className="map-controls"
      >
        <Glass radius={26} />
        <button
          type="button"
          className="map-button"
          aria-label={t(tilted ? "to2d" : "to3d")}
          onClick={() => {
            setTilted(!tilted);
            mapRef.current?.easeTo({ pitch: tilted ? 0 : TILT, bearing: 0, duration: 600 });
          }}
        >
          {tilted ? "2D" : "3D"}
        </button>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger className="map-button" aria-label={t("style")}>
            <Layers aria-hidden className="size-6" />
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              side={mobile ? "left" : "bottom"}
              align={mobile ? "start" : "center"}
              sideOffset={10}
              className="z-40 min-w-44 rounded-2xl border bg-card p-1.5 text-foreground shadow-2xl"
            >
              <DropdownMenu.RadioGroup
                value={mapStyle}
                onValueChange={(value) => setMapStyle(value as MapStyle)}
              >
                {STYLE_KEYS.map((key) => (
                  <DropdownMenu.RadioItem
                    key={key}
                    value={key}
                    className="flex h-11 cursor-pointer items-center justify-between gap-4 rounded-xl px-3 font-medium outline-none data-highlighted:bg-muted"
                  >
                    {t(key)}
                    <DropdownMenu.ItemIndicator>
                      <Check aria-hidden className="size-4 text-primary" />
                    </DropdownMenu.ItemIndicator>
                  </DropdownMenu.RadioItem>
                ))}
              </DropdownMenu.RadioGroup>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
        <button
          type="button"
          className="map-button"
          aria-label={t("locate")}
          onClick={() => locator.current?.trigger()}
        >
          <LocateFixed aria-hidden className="size-6" />
        </button>
        <button
          type="button"
          className="map-button max-md:hidden"
          aria-label={t("zoomIn")}
          onClick={() => mapRef.current?.zoomIn()}
        >
          <Plus aria-hidden className="size-6" />
        </button>
        <button
          type="button"
          className="map-button max-md:hidden"
          aria-label={t("zoomOut")}
          onClick={() => mapRef.current?.zoomOut()}
        >
          <Minus aria-hidden className="size-6" />
        </button>
      </div>
    </>
  );
}
