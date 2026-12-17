"use client";

import { useEffect, useId, useRef, useState } from "react";

import { canRefract } from "./glass";

/** Колко пиксела около лентата заема рисунката: място за издутината и сянката. */
const MARGIN = 56;
/** Радиус на ъглите на лентата. */
const RADIUS = 29;
/** Радиус на издутината около бутона (бутонът е 32, остават 5 стъкло около него). */
const BUMP = 37;
/** Радиус на вдлъбнатите извивки, с които издутината преминава в ръба на лентата. */
const FILLET = 7;
/** Ширина на ръба, в който стъклото пречупва картата. */
const BEZEL = 12;
/** Продължителност и крива на прибирането: същите като на бутона в shell.css (--spring). */
const DURATION = 450;
const SPRING = [0.3, 1.25, 0.4, 1] as const;

interface Geometry {
  width: number;
  height: number;
  /** Вертикалната лента (десктоп) се издува наляво, хоризонталната нагоре. */
  vertical: boolean;
}

interface Lenses {
  bump: string;
  bar: string;
}

/** CSS cubic-bezier като функция от времето към напредъка. */
function bezier([x1, y1, x2, y2]: readonly [number, number, number, number]) {
  const at = (u: number, a: number, b: number) =>
    3 * (1 - u) ** 2 * u * a + 3 * (1 - u) * u * u * b + u ** 3;
  const slope = (u: number, a: number, b: number) =>
    3 * (1 - u) ** 2 * a + 6 * (1 - u) * u * (b - a) + 3 * u * u * (1 - b);
  return (t: number) => {
    let u = t;
    for (let i = 0; i < 8; i++) {
      const d = slope(u, x1, x2);
      if (Math.abs(d) < 1e-6) break;
      u = Math.min(Math.max(u - (at(u, x1, x2) - t) / d, 0), 1);
    }
    return at(u, y1, y2);
  };
}
const ease = bezier(SPRING);

/**
 * Контурът на стъклото като SVG път: лентата, кръгът около бутона и две извивки между тях.
 * `sink` е колко пиксела центърът на кръга е потънал в лентата: при BUMP издутината изчезва.
 * Пътят винаги има едни и същи команди, затова всяко междинно положение е валидна форма.
 */
function outline(geometry: Geometry, sink: number): string {
  const { vertical } = geometry;
  // Мерим по дължината на лентата (x) и навътре от ръба с издутината (y).
  const length = vertical ? geometry.height : geometry.width;
  const thick = vertical ? geometry.width : geometry.height;
  const r = Math.min(RADIUS, thick / 2, length / 2);
  const cx = length / 2;
  const s = Math.min(sink, BUMP);
  const reach = BUMP + FILLET;
  const dx = Math.sqrt(Math.max(reach ** 2 - (s + FILLET) ** 2, 0));
  const k = FILLET / reach;
  const ty = -FILLET + (s + FILLET) * k;

  const p = (x: number, y: number) => {
    const [a, b] = vertical ? [y, x] : [x, y];
    return `${(a + MARGIN).toFixed(2)} ${(b + MARGIN).toFixed(2)}`;
  };
  // Вертикалната лента е огледален образ, затова посоката на дъгите се обръща.
  const sweep = (flag: 0 | 1) => (vertical ? 1 - flag : flag);
  const arc = (radius: number, flag: 0 | 1, x: number, y: number) =>
    `A${radius} ${radius} 0 0 ${sweep(flag)} ${p(x, y)}`;

  return [
    `M${p(r, 0)}`,
    `L${p(cx - dx, 0)}`,
    arc(FILLET, 0, cx - dx + dx * k, ty),
    arc(BUMP, 1, cx + dx - dx * k, ty),
    arc(FILLET, 0, cx + dx, 0),
    `L${p(length - r, 0)}`,
    arc(r, 1, length, r),
    `L${p(length, thick - r)}`,
    arc(r, 1, length - r, thick),
    `L${p(r, thick)}`,
    arc(r, 1, 0, thick - r),
    `L${p(0, r)}`,
    arc(r, 1, r, 0),
    "Z",
  ].join(" ");
}

/**
 * Разстояние до ръба на формата (отрицателно вътре), само за картата на пречупване.
 * Плавният минимум дава почти същите извивки като FILLET в контура.
 */
function distance(geometry: Geometry, bump: boolean, x: number, y: number): number {
  const hw = geometry.width / 2;
  const hh = geometry.height / 2;
  const r = Math.min(RADIUS, hw, hh);
  const qx = Math.abs(x - hw) - (hw - r);
  const qy = Math.abs(y - hh) - (hh - r);
  const bar = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  if (!bump) return bar;
  const circle =
    Math.hypot(x - (geometry.vertical ? 0 : hw), y - (geometry.vertical ? hh : 0)) - BUMP;
  const melt = 12;
  const h = Math.max(melt - Math.abs(bar - circle), 0) / melt;
  return Math.min(bar, circle) - h * h * melt * 0.25;
}

/** Карта на изместване: центърът е неутрален, а към ръба картата се пречупва като в леща. */
function lens(geometry: Geometry, bump: boolean): string {
  const width = geometry.width + 2 * MARGIN;
  const height = geometry.height + 2 * MARGIN;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return "";
  const image = context.createImageData(width, height);
  const d = (x: number, y: number) => distance(geometry, bump, x, y);
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const x = col + 0.5 - MARGIN;
      const y = row + 0.5 - MARGIN;
      const depth = -d(x, y);
      const i = (row * width + col) * 4;
      let nx = 0;
      let ny = 0;
      if (depth > -1 && depth < BEZEL) {
        const bend = (1 - Math.max(depth, 0) / BEZEL) ** 2;
        const gx = d(x + 0.5, y) - d(x - 0.5, y);
        const gy = d(x, y + 0.5) - d(x, y - 0.5);
        const norm = Math.hypot(gx, gy) || 1;
        nx = (gx / norm) * bend;
        ny = (gy / norm) * bend;
      }
      image.data[i] = 128 - nx * 127;
      image.data[i + 1] = 128 - ny * 127;
      image.data[i + 2] = 128;
      image.data[i + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

function LensFilter({ id, map, width, height }: { id: string; map: string; width: number; height: number }) {
  return (
    <filter
      id={id}
      x="0"
      y="0"
      width={width}
      height={height}
      filterUnits="userSpaceOnUse"
      primitiveUnits="userSpaceOnUse"
      colorInterpolationFilters="sRGB"
    >
      <feImage href={map} x="0" y="0" width={width} height={height} result="lens" />
      <feDisplacementMap
        in="SourceGraphic"
        in2="lens"
        scale="30"
        xChannelSelector="R"
        yChannelSelector="G"
      />
    </filter>
  );
}

/**
 * Стъклото на навигацията като една форма: лентата и полукръгът около бутона за публикуване
 * са едно парче с общ ръб, сянка и пречупване. При `sunk` издутината потъва в лентата
 * заедно с бутона. Родителят трябва да е позициониран; формата следва размера му.
 */
export function DockGlass({ sunk }: { sunk: boolean }) {
  const id = `dock${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const frameRef = useRef<HTMLSpanElement>(null);
  const fillRef = useRef<HTMLSpanElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const sinkRef = useRef(sunk ? BUMP : 0);
  const drawnRef = useRef(false);
  const [geometry, setGeometry] = useState<Geometry | null>(null);
  const [lenses, setLenses] = useState<Lenses | null>(null);

  useEffect(() => {
    const host = frameRef.current?.parentElement;
    if (!host) return;
    const refract = canRefract();
    const observer = new ResizeObserver(() => {
      const width = host.offsetWidth;
      const height = host.offsetHeight;
      if (!width || !height) return;
      const next = { width, height, vertical: height > width };
      setGeometry(next);
      setLenses(refract ? { bump: lens(next, true), bar: lens(next, false) } : null);
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const fill = fillRef.current;
    const path = pathRef.current;
    if (!geometry || !fill || !path) return;

    const draw = (sink: number) => {
      const d = outline(geometry, sink);
      fill.style.clipPath = `path("${d}")`;
      path.setAttribute("d", d);
    };
    // Пречупването следва формата само в покой: по време на движението е като на лентата.
    const refractAs = (shape: keyof Lenses) => {
      fill.style.backdropFilter = lenses ? `blur(4px) url(#${id}${shape}) saturate(1.35)` : "";
    };

    const from = sinkRef.current;
    const to = sunk ? BUMP : 0;
    // Първото рисуване (и намаленото движение) отива направо в крайното положение.
    const still = !drawnRef.current || matchMedia("(prefers-reduced-motion: reduce)").matches;
    drawnRef.current = true;
    if (from === to || still) {
      sinkRef.current = to;
      draw(to);
      refractAs(sunk ? "bar" : "bump");
      return;
    }

    refractAs("bar");
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const progress = Math.min((now - start) / DURATION, 1);
      sinkRef.current = from + (to - from) * ease(progress);
      draw(sinkRef.current);
      if (progress < 1) frame = requestAnimationFrame(step);
      else {
        sinkRef.current = to;
        if (!sunk) refractAs("bump");
      }
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [geometry, lenses, sunk, id]);

  const width = geometry ? geometry.width + 2 * MARGIN : 0;
  const height = geometry ? geometry.height + 2 * MARGIN : 0;

  return (
    <span ref={frameRef} aria-hidden data-ready={geometry ? "" : undefined} className="liquid">
      <span ref={fillRef} className="liquid-fill" />
      <svg width={width} height={height} className="liquid-art">
        <defs>
          <path ref={pathRef} id={`${id}path`} />
          <clipPath id={`${id}clip`}>
            <use href={`#${id}path`} />
          </clipPath>
          {/* Сянката е само извън формата, както при box-shadow. */}
          <mask id={`${id}out`} maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}>
            <rect width={width} height={height} fill="#fff" />
            <use href={`#${id}path`} fill="#000" />
          </mask>
          <filter id={`${id}far`} filterUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}>
            <feGaussianBlur stdDeviation="15" />
          </filter>
          <filter id={`${id}near`} filterUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}>
            <feGaussianBlur stdDeviation="1.5" />
          </filter>
          {/* Светлинен ръб: най-ярък горе вляво и долу вдясно, като при другите стъкла. */}
          <linearGradient id={`${id}edge`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style={{ stopColor: "var(--glass-edge)" }} />
            <stop offset="0.32" style={{ stopColor: "var(--glass-edge-soft)" }} />
            <stop offset="0.68" style={{ stopColor: "var(--glass-edge-soft)" }} />
            <stop offset="1" style={{ stopColor: "var(--glass-edge)" }} />
          </linearGradient>
          {lenses && (
            <>
              <LensFilter id={`${id}bump`} map={lenses.bump} width={width} height={height} />
              <LensFilter id={`${id}bar`} map={lenses.bar} width={width} height={height} />
            </>
          )}
        </defs>
        <g mask={`url(#${id}out)`}>
          <use
            href={`#${id}path`}
            transform="translate(0 10)"
            fill="rgb(0 0 0 / 0.28)"
            filter={`url(#${id}far)`}
          />
          <use
            href={`#${id}path`}
            transform="translate(0 1)"
            fill="rgb(0 0 0 / 0.2)"
            filter={`url(#${id}near)`}
          />
        </g>
        <use
          href={`#${id}path`}
          clipPath={`url(#${id}clip)`}
          fill="none"
          stroke={`url(#${id}edge)`}
          strokeWidth="2"
        />
      </svg>
    </span>
  );
}
