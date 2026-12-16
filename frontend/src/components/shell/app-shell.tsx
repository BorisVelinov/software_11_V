"use client";

import { useTheme } from "next-themes";
import dynamic from "next/dynamic";
import type { ReactNode } from "react";

import { Dock } from "./dock";
import { Panel } from "./panel";
import { ShellProvider, useIsMobile, useShell } from "./shell-context";

const MapStage = dynamic(() => import("@/components/map/map-stage"), { ssr: false });

function Layout({ children }: { children: ReactNode }) {
  const { detent, mapStyle } = useShell();
  const { resolvedTheme } = useTheme();
  const mobile = useIsMobile();
  // Стъклото взема тона на това, което е под него: картата или отворения лист.
  const overSheet = mobile && detent !== "peek";
  const dark = overSheet ? resolvedTheme === "dark" : mapStyle !== "streets";
  return (
    <div data-tone={dark ? "dark" : "light"}>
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
