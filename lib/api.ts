/** Small helpers every API route uses: validation, safety checks, friendly errors. */
import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { UserError } from "./pipeline";
import { redact } from "./env";

export const ok = (data: unknown) => NextResponse.json(data, { headers: { "cache-control": "no-store" } });
export const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

/**
 * Blocks other websites from poking your local app (CSRF). A request that
 * changes something must come from this app's own page.
 */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") !== "cross-site";
  try { return new URL(origin).host === req.headers.get("host"); } catch { return false; }
}

const buckets = new Map<string, number[]>();
/** Simple rate limit: `max` calls per `windowMs` for one route. */
export function rateLimited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= max) { buckets.set(key, hits); return true; }
  hits.push(now); buckets.set(key, hits);
  return false;
}

/** Wrap a route: origin check for writes, zod parsing, friendly errors. */
export function route<S extends z.ZodTypeAny>(schema: S | null, fn: (body: z.infer<S>, req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>) {
  return async (req: Request, ctx: { params: Promise<Record<string, string>> }) => {
    try {
      if (req.method !== "GET" && !sameOrigin(req)) return fail("Blocked: requests must come from the app itself.", 403);
      let body: unknown = undefined;
      if (schema) {
        let raw: unknown = {};
        if (req.method !== "GET") { try { raw = await req.json(); } catch { raw = {}; } }
        body = schema.parse(raw);
      }
      return await fn(body as z.infer<S>, req, ctx);
    } catch (e) {
      if (e instanceof ZodError) return fail(e.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; "));
      if (e instanceof UserError) return fail(e.message, 409);
      console.error("[api]", redact(e instanceof Error ? e.stack ?? e.message : String(e)));
      return fail("Something went wrong on the server. Check the black window for details.", 500);
    }
  };
}
