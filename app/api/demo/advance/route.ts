import { z } from "zod";
import { route, ok, fail } from "@/lib/api";
import { advanceDemo } from "@/lib/pipeline";
import { liveDataEnabled } from "@/lib/data/market";

export const POST = route(z.object({ minutes: z.number().int().min(5).max(390) }), async (b) => {
  if (liveDataEnabled()) return fail("Live data is on, so the clock is real time.", 409);
  return ok({ clock: await advanceDemo(b.minutes) });
});
