/** Password gate for every page and API route, when APP_PASSWORD is set. Off on your own computer. */
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, sameText, sessionToken } from "./lib/auth";

const OPEN = new Set(["/login", "/api/login", "/api/health", "/icon.svg", "/favicon.ico"]);

export async function middleware(req: NextRequest) {
  const password = process.env.APP_PASSWORD;
  if (!password) return NextResponse.next();
  const path = req.nextUrl.pathname;
  if (OPEN.has(path)) return NextResponse.next();
  const token = req.cookies.get(SESSION_COOKIE)?.value ?? "";
  if (token && sameText(token, await sessionToken(password))) return NextResponse.next();
  if (path.startsWith("/api/")) return NextResponse.json({ error: "Log in first." }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = path === "/" ? "" : `?next=${encodeURIComponent(path)}`;
  return NextResponse.redirect(url);
}

export const config = {
  runtime: "nodejs", // reads APP_PASSWORD when the server starts, not when it's built
  matcher: ["/((?!_next/static|_next/image).*)"],
};
