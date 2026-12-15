import "server-only";

import { queryString } from "./api-client";

/**
 * Публични данни за сървърно рендиране. Връща null при грешка, за да не пада
 * страницата (по време на build бекендът не е достъпен).
 */
export async function serverGet<T>(
  path: string,
  query: Record<string, string | number> = {},
): Promise<T | null> {
  const base = process.env.BACKEND_URL;
  if (!base) return null;
  try {
    const url = new URL(`api/${path}${queryString(query)}`, base.endsWith("/") ? base : `${base}/`);
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}
