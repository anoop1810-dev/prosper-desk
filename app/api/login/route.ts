import { z } from "zod";
import { NextResponse } from "next/server";
import { route, fail, rateLimited } from "@/lib/api";
import { SESSION_COOKIE, sameText, sessionToken } from "@/lib/auth";

/** Log in (cloud only). POST {password} sets the session cookie; {logout:true} clears it. */
export const POST = route(z.union([z.object({ password: z.string().max(200) }), z.object({ logout: z.literal(true) })]), async (b, req) => {
  const secure = new URL(req.url).protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";
  if ("logout" in b) {
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 0 });
    return res;
  }
  const password = process.env.APP_PASSWORD;
  if (!password) return fail("No password is set on this server, so there's nothing to log in to.", 400);
  if (rateLimited("login", 8, 60_000)) return fail("Too many tries. Wait a minute.", 429);
  if (!sameText(b.password, password)) return fail("Wrong password.", 401);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, await sessionToken(password), { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 30 * 86400 });
  return res;
});
