/**
 * Next 16 преименува middleware на proxy. Подновява сесията на Supabase и пренасочва към
 * входа, ако няма влязъл потребител. Истинската проверка на правата е в Python.
 */
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { isSupabaseConfigured, supabaseKey, supabaseUrl } from "@/lib/supabase/config";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  let signedIn = false;
  if (isSupabaseConfigured) {
    const client = createServerClient(supabaseUrl, supabaseKey, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (items) => {
          for (const { name, value } of items) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of items) response.cookies.set(name, value, options);
        },
      },
    });
    const { data } = await client.auth.getClaims();
    signedIn = Boolean(data?.claims.sub);
  }
  if (signedIn) return response;
  const login = new URL("/login", request.url);
  login.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: [
    "/trips/new",
    "/my-trips/:path*",
    "/messages/:path*",
    "/friends",
    "/notifications",
    "/profile/edit",
    "/onboarding",
    "/admin/:path*",
  ],
};
