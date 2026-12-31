import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_KEY, SUPABASE_URL } from "./lib/env";
import { readSession, UNREACHABLE } from "./lib/session";

// Refreshes the session cookie and keeps signed-out visitors out of the app.
// Data itself is protected by row level security in the database.
export async function proxy(request: NextRequest) {
  // AI assistants have a key instead of a session. The route checks it.
  if (/^\/api\/mcp(\/|$)/.test(request.nextUrl.pathname)) return NextResponse.next();

  let response = NextResponse.next({ request });

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(list, headers) {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) {
          response.cookies.set(name, value, options);
        }
        for (const [name, value] of Object.entries(headers)) {
          response.headers.set(name, value);
        }
      },
    },
  });

  const session = await readSession(supabase);
  const signedIn = session !== null;
  const { pathname } = request.nextUrl;

  const redirectTo = (path: string) => {
    const redirect = NextResponse.redirect(new URL(path, request.url));
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  };

  // Email confirmation links land on "/" when the project only allows its Site URL.
  if (pathname === "/") {
    return NextResponse.redirect(new URL(`/auth/confirm${request.nextUrl.search}`, request.url));
  }
  if (pathname.startsWith("/api/auth/")) return response;
  // Supabase is unreachable, which says nothing about the session. Keep it.
  if (session === UNREACHABLE) {
    return pathname.startsWith("/api/")
      ? NextResponse.json({ error: "Could not reach Supabase" }, { status: 503 })
      : response;
  }
  if (pathname.startsWith("/api/") && !signedIn) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }
  if ((pathname.startsWith("/app") || pathname === "/welcome") && !signedIn) return redirectTo("/login");
  if ((pathname === "/login" || pathname === "/signup") && signedIn) return redirectTo("/app/notes");
  return response;
}

export const config = {
  matcher: [
    "/app/:path*",
    "/welcome",
    "/login",
    "/signup",
    "/api/:path*",
    { source: "/", has: [{ type: "query", key: "code" }] },
  ],
};
