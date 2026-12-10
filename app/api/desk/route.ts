import { z } from "zod";
import { route, ok } from "@/lib/api";
import { buildDesk } from "@/lib/desk";

export const dynamic = "force-dynamic";

/** The Agent Desk feed. `since` = the last event id the page already has. */
export const GET = route(null, async (_b, req) => {
  const since = z.coerce.number().int().min(0).catch(0).parse(new URL(req.url).searchParams.get("since"));
  return ok(await buildDesk(since));
});
