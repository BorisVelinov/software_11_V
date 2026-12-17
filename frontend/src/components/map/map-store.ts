import type { LngLat } from "@/lib/geo";

export type MapStyle = "satellite" | "streets" | "night";

export interface MapMarker {
  lat: number;
  lng: number;
  kind: "start" | "end" | "stop" | "pickup" | "dropoff" | "meeting";
  label?: string;
}

/** Табела с цена, която може да се натисне. */
export interface MapPin {
  lat: number;
  lng: number;
  title: string;
  text: string;
  onSelect: () => void;
}

export interface RideMapProps {
  /** Encoded polyline на всеки маршрут; active е основният, -1 значи без основен. */
  routes?: string[];
  active?: number;
  /** Участъкът на пътника, в различен цвят. */
  highlight?: LngLat[];
  markers?: MapMarker[];
  pins?: MapPin[];
  /** Камерата показва цялата страна, вместо да се приближава до данните. */
  overview?: boolean;
  onMapClick?: (point: { lat: number; lng: number }) => void;
  onRouteSelect?: (index: number) => void;
}

export const EMPTY_MAP: RideMapProps = {};

/**
 * Картата е една за цялото приложение и не се пресъздава при навигация. Екраните само
 * публикуват какво да показва тя; последният публикувал е собственик.
 */
let current: { owner: object | null; props: RideMapProps } = { owner: null, props: EMPTY_MAP };
const listeners = new Set<() => void>();

function set(next: typeof current) {
  current = next;
  listeners.forEach((listener) => listener());
}

export const mapStore = {
  publish: (owner: object, props: RideMapProps) => set({ owner, props }),
  release: (owner: object) => {
    if (current.owner === owner) set({ owner: null, props: EMPTY_MAP });
  },
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  get: () => current.props,
};
