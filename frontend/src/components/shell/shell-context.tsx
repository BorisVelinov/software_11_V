"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import type { MapStyle } from "@/components/map/map-store";

/** Височина на панела на телефон: скрит (само карта), наполовина, почти цял екран. */
export type Detent = "peek" | "half" | "full";

export type Section = "map" | "trips" | "new" | "messages" | "account";

export function sectionOf(path: string): Section {
  if (path === "/trips/new") return "new";
  if (path === "/" || /^\/(search|trips|route|u)(\/|$)/.test(path)) return "map";
  if (path.startsWith("/my-trips")) return "trips";
  if (/^\/(messages|friends)(\/|$)/.test(path)) return "messages";
  return "account";
}

/** Екраните, които показват нещо на картата, я оставят видима. */
export function defaultDetent(path: string): Detent {
  if (path === "/") return "peek";
  return /^\/(search|trips|route)(\/|$)/.test(path) ? "half" : "full";
}

/** Границата трябва да съвпада с тази в shell.css. */
const MOBILE = "(width < 48rem)";

export function useIsMobile(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const query = matchMedia(MOBILE);
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => matchMedia(MOBILE).matches,
    () => false,
  );
}

interface Shell {
  path: string;
  detent: Detent;
  setDetent: (detent: Detent) => void;
  /** Само за десктоп: панелът е прибран, за да се вижда цялата карта. */
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  mapStyle: MapStyle;
  setMapStyle: (style: MapStyle) => void;
}

const ShellContext = createContext<Shell | null>(null);

export function ShellProvider({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [state, setState] = useState({ path, detent: defaultDetent(path), collapsed: false });
  const [mapStyle, setMapStyle] = useState<MapStyle>("satellite");
  // При смяна на страницата панелът се връща в подходящото за нея положение.
  if (state.path !== path) setState({ path, detent: defaultDetent(path), collapsed: false });

  const value = useMemo<Shell>(
    () => ({
      ...state,
      setDetent: (detent) => setState((current) => ({ ...current, detent })),
      setCollapsed: (collapsed) => setState((current) => ({ ...current, collapsed })),
      mapStyle,
      setMapStyle,
    }),
    [state, mapStyle],
  );
  return <ShellContext value={value}>{children}</ShellContext>;
}

export function useShell(): Shell {
  const shell = useContext(ShellContext);
  if (!shell) throw new Error("useShell извън ShellProvider");
  return shell;
}
