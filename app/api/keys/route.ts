import { z } from "zod";
import { route, ok } from "@/lib/api";
import { saveEnv } from "@/lib/env";

const key = z.string().trim().max(300).regex(/^[^\s]*$/, "no spaces").optional();
const Body = z.object({
  ALPACA_KEY_ID: key, ALPACA_SECRET_KEY: key, ANTHROPIC_API_KEY: key, XAI_API_KEY: key,
  ANTHROPIC_MODEL: key, XAI_MODEL: key,
});

/** Saves keys to .env.local on this computer. Send "" to remove one. Never returns keys. */
export const POST = route(Body, async (b) => {
  await saveEnv(b);
  return ok({ saved: Object.keys(b).filter((k) => (b as Record<string, string | undefined>)[k] !== undefined) });
});
