"use client";

import dynamic from "next/dynamic";

import { Skeleton } from "@/components/ui/misc";

import type { RideMapProps } from "./ride-map-inner";

export type { MapMarker, RideMapProps } from "./ride-map-inner";

const Inner = dynamic(() => import("./ride-map-inner"), {
  ssr: false,
  loading: () => <Skeleton className="h-full min-h-64 w-full" />,
});

export function RideMap(props: RideMapProps) {
  return <Inner {...props} />;
}
