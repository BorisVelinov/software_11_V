"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";

import { canRefract } from "./glass";

/** Колко пиксела около лентата заема рисунката: място за издутината и сянката. */
const MARGIN = 44;
/** Радиус на ъглите на лентата. */
const RADIUS = 29;
/** Радиус на издутината около бутона (бутонът е 32, остават 5 стъкло около него). */
const BUMP = 37;
/** Колко меко се сливат лентата и издутината: по-голямо дава по-широки извивки. */
const MELT = 12;
/** Ширина на ръба, в който стъклото пречупва картата. */
const BEZEL = 12;

interface Shape {
  width: number;
  height: number;
  /** Вертикалната лента (десктоп) се издува наляво, хоризонталната нагоре. */
  vertical: boolean;
}

interface Art {
  width: number;
  height: number;
  fill: string;
  rim: string;
  shadow: string;
  lens?: string;
}

/**
 * Разстояние до ръба на формата (отрицателно вътре): лентата и кръгът около бутона, слети
 * с плавен минимум. Плавният минимум сам дава вдлъбнатите извивки там, където се срещат.
 */
function distance(shape: Shape, x: number, y: number): number {
  const hw = shape.width / 2;
  const hh = shape.height / 2;
  const r = Math.min(RADIUS, hw, hh);
  const qx = Math.abs(x - hw) - (hw - r);
  const qy = Math.abs(y - hh) - (hh - r);
  const bar = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  const bump =
    Math.hypot(x - (shape.vertical ? 0 : hw), y - (shape.vertical ? hh : 0)) - BUMP;
  const h = Math.max(MELT - Math.abs(bar - bump), 0) / MELT;
  return Math.min(bar, bump) - h * h * MELT * 0.25;
}

const clamp = (value: number) => Math.min(Math.max(value, 0), 1);

function normal(shape: Shape, x: number, y: number): [number, number] {
  const e = 0.5;
  const nx = distance(shape, x + e, y) - distance(shape, x - e, y);
  const ny = distance(shape, x, y + e) - distance(shape, x, y - e);
  const length = Math.hypot(nx, ny) || 1;
  return [nx / length, ny / length];
}

/** Мека сянка като box-shadow: пълна под формата и гаснеща навън. */
function falloff(d: number, blur: number): number {
  if (d <= 0) return 1;
  const sigma = blur / 2;
  return Math.exp(-(d * d) / (2 * sigma * sigma));
}

function toUrl(canvas: HTMLCanvasElement, image: ImageData): string {
  canvas.getContext("2d")?.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

/** Рисува трите маски (стъкло, светъл ръб, сянка) и картата за пречупване. */
function draw(shape: Shape, scale: number, refract: boolean): Art {
  const width = shape.width + 2 * MARGIN;
  const height = shape.height + 2 * MARGIN;
  const cw = Math.round(width * scale);
  const ch = Math.round(height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const fill = new ImageData(cw, ch);
  const rim = new ImageData(cw, ch);
  const shadow = new ImageData(cw, ch);

  for (let row = 0; row < ch; row++) {
    for (let col = 0; col < cw; col++) {
      const x = (col + 0.5) / scale - MARGIN;
      const y = (row + 0.5) / scale - MARGIN;
      const d = distance(shape, x, y);
      const i = (row * cw + col) * 4;
      const cover = clamp(0.5 - d * scale);
      fill.data[i] = fill.data[i + 1] = fill.data[i + 2] = 255;
      fill.data[i + 3] = cover * 255;

      rim.data[i] = rim.data[i + 1] = rim.data[i + 2] = 255;
      if (d < 0.5 && d > -10) {
        const [nx, ny] = normal(shape, x, y);
        // Светлина като при истинско стъкло: най-ярко горе вляво и долу вдясно.
        const light = 0.15 + 0.85 * Math.abs(-0.7071 * nx - 0.7071 * ny) ** 2;
        const band = cover - clamp(0.5 - (d + 1) * scale);
        // Слабо сияние по долния вътрешен ръб, както преди при inset сянката.
        const glow = d < 0 ? 0.3 * clamp(1 + d / 9) * Math.max(ny, 0) * cover : 0;
        rim.data[i + 3] = clamp(band * light + glow) * 255;
      }

      if (cover < 1) {
        const far = 0.28 * falloff(distance(shape, x, y - 10), 30);
        const near = 0.2 * falloff(distance(shape, x, y - 1), 3);
        shadow.data[i + 3] = (1 - cover) * (far + near - far * near) * 255;
      }
    }
  }

  const art: Art = {
    width,
    height,
    fill: toUrl(canvas, fill),
    rim: toUrl(canvas, rim),
    shadow: toUrl(canvas, shadow),
  };

  if (refract) {
    const lensCanvas = document.createElement("canvas");
    lensCanvas.width = width;
    lensCanvas.height = height;
    const lens = new ImageData(width, height);
    for (let row = 0; row < height; row++) {
      for (let col = 0; col < width; col++) {
        const x = col + 0.5 - MARGIN;
        const y = row + 0.5 - MARGIN;
        const depth = -distance(shape, x, y);
        const i = (row * width + col) * 4;
        let dx = 0;
        let dy = 0;
        if (depth > -1 && depth < BEZEL) {
          const bend = (1 - Math.max(depth, 0) / BEZEL) ** 2;
          const [nx, ny] = normal(shape, x, y);
          dx = nx * bend;
          dy = ny * bend;
        }
        lens.data[i] = 128 - dx * 127;
        lens.data[i + 1] = 128 - dy * 127;
        lens.data[i + 2] = 128;
        lens.data[i + 3] = 255;
      }
    }
    art.lens = toUrl(lensCanvas, lens);
  }
  return art;
}

const masked = (url: string): CSSProperties => ({
  maskImage: `url(${url})`,
  WebkitMaskImage: `url(${url})`,
});

/**
 * Стъклото на навигацията като една форма: лентата и полукръгът около бутона за публикуване
 * са едно парче с общ ръб, сянка и пречупване, а не две части една до друга.
 * Родителят трябва да е позициониран; рисунката следва размера му.
 */
export function DockGlass() {
  const id = `dock${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const ref = useRef<HTMLSpanElement>(null);
  const [art, setArt] = useState<Art | null>(null);

  useEffect(() => {
    const host = ref.current?.parentElement;
    if (!host) return;
    const refract = canRefract();
    const observer = new ResizeObserver(() => {
      const width = host.offsetWidth;
      const height = host.offsetHeight;
      if (!width || !height) return;
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      setArt(draw({ width, height, vertical: height > width }, scale, refract));
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  const fillStyle: CSSProperties = art ? masked(art.fill) : {};
  if (art?.lens) fillStyle.backdropFilter = `blur(4px) url(#${id}) saturate(1.35)`;

  return (
    <span ref={ref} aria-hidden data-ready={art ? "" : undefined} className="liquid">
      {art && <span className="liquid-shadow" style={masked(art.shadow)} />}
      <span className="liquid-fill" style={fillStyle} />
      {art && <span className="liquid-rim" style={masked(art.rim)} />}
      {art?.lens && (
        <svg aria-hidden width="0" height="0" className="absolute">
          <filter
            id={id}
            x="0"
            y="0"
            width={art.width}
            height={art.height}
            filterUnits="userSpaceOnUse"
            primitiveUnits="userSpaceOnUse"
            colorInterpolationFilters="sRGB"
          >
            <feImage
              href={art.lens}
              x="0"
              y="0"
              width={art.width}
              height={art.height}
              result="lens"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="lens"
              scale="30"
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </svg>
      )}
    </span>
  );
}
