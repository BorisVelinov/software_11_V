import type { StyleSpecification } from "maplibre-gl";

/**
 * Маха `url` от източниците, които вече имат `tiles`. Esri дава `url` без ключа, отговорът е
 * „Token Required“, понякога без CORS хедър, и тогава браузърът спира целия слой с имената
 * и пътищата. Адресите в `tiles` съдържат ключа и са достатъчни.
 */
export function withoutSourceUrls(style: StyleSpecification): StyleSpecification {
  const sources = Object.fromEntries(
    Object.entries(style.sources).map(([id, source]) => {
      if (!("tiles" in source) || !source.tiles?.length || !("url" in source)) return [id, source];
      const rest = { ...source };
      delete rest.url;
      return [id, rest];
    }),
  );
  return { ...style, sources };
}
