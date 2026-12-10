/** Cloud keys: host environment variables work, and Settings can still override or remove them. */
import { expect, test } from "vitest";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

test("keys come from the host until Settings saves or removes one", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "desk-"));
  process.env.DATA_DIR = dir;
  process.env.ALPACA_KEY_ID = "PKFROMHOST";
  const { env, saveEnv } = await import("@/lib/env");
  expect(env("ALPACA_KEY_ID")).toBe("PKFROMHOST"); // no file yet: host value
  await saveEnv({ ANTHROPIC_API_KEY: "sk-ant-saved" });
  expect(env("ALPACA_KEY_ID")).toBe("PKFROMHOST"); // untouched by Settings: still the host value
  expect(readFileSync(path.join(dir, ".env.local"), "utf8")).toContain("ANTHROPIC_API_KEY=sk-ant-saved"); // saved on the data disk
  await saveEnv({ ALPACA_KEY_ID: "" });
  expect(env("ALPACA_KEY_ID")).toBe(""); // removed in Settings: stays removed
  delete process.env.DATA_DIR; delete process.env.ALPACA_KEY_ID;
});
