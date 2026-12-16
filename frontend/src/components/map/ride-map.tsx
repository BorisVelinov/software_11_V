"use client";

import { useEffect, useRef } from "react";

import { mapStore, type RideMapProps } from "./map-store";

export type { MapMarker, MapPin, RideMapProps } from "./map-store";

/** Показва данните на екрана върху постоянната карта (MapStage). Не рисува нищо на място. */
export function RideMap(props: RideMapProps) {
  const owner = useRef({});
  useEffect(() => {
    mapStore.publish(owner.current, props);
  });
  useEffect(() => {
    const id = owner.current;
    return () => mapStore.release(id);
  }, []);
  return null;
}
