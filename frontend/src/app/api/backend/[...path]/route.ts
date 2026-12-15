import { NextResponse, type NextRequest } from "next/server";

import { accessToken } from "@/lib/supabase/server";

/**
 * Тънък proxy към private FastAPI service-а. Тук няма бизнес логика: само добавя
 * access token-а на Supabase от бисквитките (и го подновява, ако е изтекъл).
 */
const FORWARDED = ["content-type", "x-forwarded-for"];

function error(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status });
}

async function proxy(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const base = process.env.BACKEND_URL;
  if (!base) return error("backend_unavailable", "Сървърът не е настроен.", 503);

  // CSRF защита: записващите заявки трябва да идват от същия адрес.
  const origin = request.headers.get("origin");
  if (request.method !== "GET" && origin) {
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    if (new URL(origin).host !== host) return error("forbidden", "Невалиден произход.", 403);
  }

  const { path } = await context.params;
  if (path.some((part) => part === "." || part === ".." || part.includes("/"))) {
    return error("not_found", "Не е намерено.", 404);
  }
  const url = new URL(
    `api/${path.map(encodeURIComponent).join("/")}`,
    base.endsWith("/") ? base : `${base}/`,
  );
  url.search = request.nextUrl.search;

  const headers = new Headers();
  for (const name of FORWARDED) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const token = await accessToken();
  if (token) headers.set("authorization", `Bearer ${token}`);

  try {
    const response = await fetch(url, {
      method: request.method,
      headers,
      body: request.method === "GET" ? undefined : await request.arrayBuffer(),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(30_000),
    });
    const result = new NextResponse(response.body, { status: response.status });
    result.headers.set(
      "content-type",
      response.headers.get("content-type") ?? "application/json",
    );
    return result;
  } catch {
    return error("backend_unavailable", "Сървърът не отговаря. Опитайте отново.", 502);
  }
}

export { proxy as DELETE, proxy as GET, proxy as PATCH, proxy as POST, proxy as PUT };
