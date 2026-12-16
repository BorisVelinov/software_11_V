"use client";

import { ChevronUp, PanelLeftClose, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, type PointerEvent, type ReactNode } from "react";

import { Glass } from "./glass";
import { sectionOf, useIsMobile, useShell, type Detent } from "./shell-context";

const ORDER: Detent[] = ["full", "half", "peek"];
/** Преместване, след което допирът се смята за влачене, в пиксели. */
const SLOP = 6;
const TEXT_FIELDS = "textarea, input:not([type=checkbox], [type=radio], [type=range])";

/** Отместването на панела надолу за всяко положение; 0.6 е --sheet-half от shell.css. */
function offsets(sheet: HTMLElement): Record<Detent, number> {
  const height = sheet.offsetHeight;
  return { full: 0, half: Math.max(0, height - window.innerHeight * 0.6), peek: height };
}

/** Дали допирът е в списък със собствено превъртане (например чат). */
function insideScroller(target: Element | null, body: HTMLElement): boolean {
  for (let node = target; node && node !== body; node = node.parentElement) {
    const scrolls = node.scrollHeight > node.clientHeight + 1;
    if (scrolls && /auto|scroll/.test(getComputedStyle(node).overflowY)) return true;
  }
  return false;
}

/** Съдържанието на страницата: лист, който се влачи, на телефон; плаващ панел на десктоп. */
export function Panel({ children }: { children: ReactNode }) {
  const t = useTranslations("shell");
  const { path, detent, setDetent, collapsed, setCollapsed } = useShell();
  const mobile = useIsMobile();
  const sheet = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const drag = useRef({ x: 0, y: 0, base: 0, lastY: 0, lastTime: 0, speed: 0, moved: false });
  const hidden = mobile ? detent === "peek" : collapsed;
  const section = sectionOf(path);

  useEffect(() => {
    body.current?.scrollTo(0, 0);
  }, [path]);

  function begin(x: number, y: number) {
    const base = sheet.current ? offsets(sheet.current)[detent] : 0;
    drag.current = { x, y, base, lastY: y, lastTime: performance.now(), speed: 0, moved: false };
  }

  function move(y: number) {
    const state = drag.current;
    const now = performance.now();
    state.speed = (y - state.lastY) / Math.max(1, now - state.lastTime);
    state.lastY = y;
    state.lastTime = now;
    state.moved = true;
    if (!sheet.current) return;
    sheet.current.style.transition = "none";
    sheet.current.style.transform = `translateY(${Math.max(0, state.base + y - state.y)}px)`;
  }

  /** Пуска панела в най-близкото положение, като отчита и скоростта на движението. */
  function end() {
    const state = drag.current;
    if (!sheet.current || !state.moved) return;
    const targets = offsets(sheet.current);
    const landing = state.base + state.lastY - state.y + state.speed * 180;
    const next = ORDER.reduce((best, key) =>
      Math.abs(targets[key] - landing) < Math.abs(targets[best] - landing) ? key : best,
    );
    sheet.current.style.transition = "";
    sheet.current.style.transform = "";
    setDetent(next);
  }

  const latest = useRef({ begin, move, end, detent });
  useEffect(() => {
    latest.current = { begin, move, end, detent };
  });

  // Влаченето трябва да може да спре превъртането, затова touchmove не е passive.
  useEffect(() => {
    const element = sheet.current;
    const content = body.current;
    if (!element || !content || !mobile) return;
    let mode: "idle" | "undecided" | "drag" = "idle";

    const start = (event: TouchEvent) => {
      const touch = event.touches[0];
      const target = event.target as Element;
      mode = "idle";
      if (!touch || event.touches.length > 1 || target.closest("input[type=range]")) return;
      if (content.contains(target) && insideScroller(target, content)) return;
      mode = "undecided";
      latest.current.begin(touch.clientX, touch.clientY);
    };
    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!touch || mode === "idle") return;
      if (mode === "undecided") {
        const dx = touch.clientX - drag.current.x;
        const dy = touch.clientY - drag.current.y;
        if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
        const scrolls =
          content.contains(event.target as Node) &&
          (dy > 0 ? content.scrollTop > 0 : latest.current.detent === "full");
        mode = Math.abs(dx) > Math.abs(dy) || scrolls ? "idle" : "drag";
        if (mode === "idle") return;
      }
      if (event.cancelable) event.preventDefault();
      latest.current.move(touch.clientY);
    };
    const finish = () => {
      if (mode === "drag") latest.current.end();
      mode = "idle";
    };
    element.addEventListener("touchstart", start, { passive: true });
    element.addEventListener("touchmove", onMove, { passive: false });
    element.addEventListener("touchend", finish);
    element.addEventListener("touchcancel", finish);
    return () => {
      element.removeEventListener("touchstart", start);
      element.removeEventListener("touchmove", onMove);
      element.removeEventListener("touchend", finish);
      element.removeEventListener("touchcancel", finish);
    };
  }, [mobile]);

  const isMouse = (event: PointerEvent) => event.pointerType === "mouse";
  const home = path === "/";
  const label = home ? "where" : path === "/search" ? "results" : "open";

  return (
    <>
      <button
        type="button"
        data-detent={detent}
        data-collapsed={collapsed}
        className="sheet-pill"
        onClick={() => {
          if (mobile) setDetent("half");
          else setCollapsed(false);
        }}
      >
        <Glass radius={26} />
        <span className="relative flex flex-1 items-center gap-2.5">
          {home && <Search aria-hidden className="size-5" />}
          {t(label)}
          {!home && <ChevronUp aria-hidden className="ml-auto size-5 md:rotate-90" />}
        </span>
      </button>

      <main
        ref={sheet}
        data-detent={detent}
        data-collapsed={collapsed}
        data-wide={section === "messages" || path.startsWith("/admin")}
        inert={hidden}
        className="sheet"
        onFocus={(event) => {
          // Клавиатурата закрива половината екран, затова листът се вдига.
          if (mobile && event.target.matches(TEXT_FIELDS)) setDetent("full");
        }}
      >
        <button
          type="button"
          aria-label={t(detent === "full" ? "shrink" : "expand")}
          className="flex h-7 shrink-0 cursor-grab touch-none items-center justify-center md:hidden"
          onClick={() => {
            // Краят на влачене с мишка също поражда click.
            if (drag.current.moved) drag.current.moved = false;
            else setDetent(detent === "full" ? "half" : "full");
          }}
          onPointerDown={(event) => {
            if (!isMouse(event)) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            begin(event.clientX, event.clientY);
          }}
          onPointerMove={(event) => {
            if (!isMouse(event) || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
            const { moved, y } = drag.current;
            if (moved || Math.abs(event.clientY - y) > SLOP) move(event.clientY);
          }}
          onPointerUp={(event) => {
            if (isMouse(event)) end();
          }}
        >
          <span className="h-1.25 w-10 rounded-full bg-muted-foreground/50" />
        </button>
        <button
          type="button"
          aria-label={t("collapse")}
          title={t("collapse")}
          className="absolute top-2 left-[calc(100%+0.5rem)] hidden size-10 place-items-center rounded-full bg-card shadow-lg hover:bg-muted md:grid"
          onClick={() => setCollapsed(true)}
        >
          <PanelLeftClose aria-hidden className="size-4.5" />
        </button>
        <div ref={body} className="sheet-body">
          <div className="@container px-4 pt-1 md:px-5 md:pt-5">{children}</div>
        </div>
      </main>
    </>
  );
}
