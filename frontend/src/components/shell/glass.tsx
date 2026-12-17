"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";

interface Lens {
  width: number;
  height: number;
  map: string;
}

/** Ширина на скосения ръб, в който стъклото пречупва картата, в пиксели. */
const BEZEL = 12;

/**
 * Карта на изместване за правоъгълник със заоблени ъгли: центърът е неутрален, а към ръба
 * пикселите се взимат все по-навътре, както при леща.
 */
function lensMap(width: number, height: number, radius: number): string {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return "";
  const image = context.createImageData(width, height);
  const r = Math.min(radius, width / 2, height / 2);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const px = x + 0.5 - width / 2;
      const py = y + 0.5 - height / 2;
      const qx = Math.abs(px) - (width / 2 - r);
      const qy = Math.abs(py) - (height / 2 - r);
      const corner = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
      const depth = r - corner - Math.min(Math.max(qx, qy), 0);
      const bend = depth < BEZEL ? (1 - Math.max(depth, 0) / BEZEL) ** 2 : 0;
      let nx = 0;
      let ny = 0;
      if (corner > 0) {
        nx = (Math.max(qx, 0) / corner) * Math.sign(px);
        ny = (Math.max(qy, 0) / corner) * Math.sign(py);
      } else if (qx > qy) {
        nx = Math.sign(px);
      } else {
        ny = Math.sign(py);
      }
      const i = (y * width + x) * 4;
      image.data[i] = 128 - nx * bend * 127;
      image.data[i + 1] = 128 - ny * bend * 127;
      image.data[i + 2] = 128;
      image.data[i + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

/** Само Chromium изпълнява SVG филтър в backdrop-filter; Safari го приема, но не рисува нищо. */
export function canRefract(): boolean {
  const { userAgentData } = navigator as {
    userAgentData?: { brands: { brand: string }[] };
  };
  return (
    Boolean(userAgentData?.brands.some(({ brand }) => brand === "Chromium")) &&
    !matchMedia("(prefers-reduced-transparency: reduce), (prefers-contrast: more)").matches
  );
}

/**
 * Слой Liquid Glass зад съдържанието на плаваща контрола. Родителят трябва да е позициониран.
 * Навсякъде има размазване и светлинен ръб, а в Chromium и истинско пречупване по краищата.
 */
export function Glass({ radius }: { radius: number }) {
  const id = `lens${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const ref = useRef<HTMLSpanElement>(null);
  const [lens, setLens] = useState<Lens | null>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element || !canRefract()) return;
    const observer = new ResizeObserver(() => {
      const width = element.offsetWidth;
      const height = element.offsetHeight;
      if (width && height) setLens({ width, height, map: lensMap(width, height, radius) });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [radius]);

  const style = { "--radius-glass": `${radius}px` } as CSSProperties;
  if (lens?.map) style.backdropFilter = `blur(4px) url(#${id}) saturate(1.35)`;

  return (
    <>
      <span ref={ref} aria-hidden className="glass absolute inset-0 block" style={style} />
      {lens?.map && (
        <svg aria-hidden width="0" height="0" className="absolute">
          <filter
            id={id}
            x="0"
            y="0"
            width={lens.width}
            height={lens.height}
            filterUnits="userSpaceOnUse"
            primitiveUnits="userSpaceOnUse"
            colorInterpolationFilters="sRGB"
          >
            <feImage
              href={lens.map}
              x="0"
              y="0"
              width={lens.width}
              height={lens.height}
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
    </>
  );
}
