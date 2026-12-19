"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";

import { Dock } from "./dock";
import { Panel } from "./panel";
import { ShellProvider, useShell } from "./shell-context";

const MapStage = dynamic(() => import("@/components/map/map-stage"), { ssr: false });

function Layout({ children }: { children: ReactNode }) {
  const { mapStyle } = useShell();
  return (
    <div data-map={mapStyle}>
      <MapStage />
      <Panel>{children}</Panel>
      <Dock />
    </div>
  );
}

/** Постоянната карта, панелът със страницата и навигацията. */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <ShellProvider>
      <Layout>{children}</Layout>
    </ShellProvider>
  );
}
