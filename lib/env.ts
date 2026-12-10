/**
 * API KEYS · read from .env.local (written by the Settings page) or the
 * environment. Keys only ever live on the server. They're never sent to the
 * browser: the UI only sees "saved, ends in 1234".
 */
import { promises as fs, readFileSync } from "node:fs";
import path from "node:path";

export const KEY_NAMES = ["ALPACA_KEY_ID", "ALPACA_SECRET_KEY", "ANTHROPIC_API_KEY", "XAI_API_KEY", "ANTHROPIC_MODEL", "XAI_MODEL"] as const;
export type KeyName = (typeof KEY_NAMES)[number];

/** Cloud: DATA_DIR (a persistent disk) holds both your saved state and keys saved in Settings. */
export const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
const ENV_FILE = process.env.DATA_DIR ? path.join(process.env.DATA_DIR, ".env.local") : path.join(process.cwd(), ".env.local");

function parse(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

/** Fresh read every call, so a key saved in Settings works without a restart. */
export function env(name: KeyName): string {
  // .env.local is the source of truth once it exists (Next.js keeps old values in
  // process.env after a key is removed). No file: fall back to the environment,
  // e.g. keys set in Vercel's dashboard.
  // A key written by Settings wins, even when it's blank (blank = you removed it).
  // A key Settings never touched comes from the environment (your host's dashboard in the cloud).
  let file: Record<string, string> = {};
  try { file = parse(readFileSync(ENV_FILE, "utf8")); } catch { /* no file yet */ }
  return (name in file ? file[name] : process.env[name] ?? "").trim();
}

export async function saveEnv(values: Partial<Record<KeyName, string>>) {
  let file: Record<string, string> = {};
  try { file = parse(await fs.readFile(ENV_FILE, "utf8")); } catch { /* new file */ }
  for (const [k, v] of Object.entries(values)) {
    if (v === undefined) continue;
    file[k] = v.replace(/[\r\n]/g, ""); // "" stays in the file: it means "removed", so an old environment value can't come back
  }
  const body = "# Saved by the Settings page. Keep this file private.\n" +
    Object.entries(file).map(([k, v]) => `${k}=${v}`).join("\n") + "\n";
  await fs.mkdir(path.dirname(ENV_FILE), { recursive: true });
  await fs.writeFile(ENV_FILE + ".tmp", body, { mode: 0o600 });
  await fs.rename(ENV_FILE + ".tmp", ENV_FILE);
}

export const mask = (v: string) => (v ? `•••• ${v.slice(-4)}` : "");

/** Hide anything that looks like a key in text before it's logged or shown. */
export function redact(text: string): string {
  let out = text;
  for (const k of KEY_NAMES) { const v = env(k); if (v && v.length > 8) out = out.split(v).join("••••"); }
  return out.replace(/(sk-ant-|xai-|sk-|PK|AK)[A-Za-z0-9_\-]{8,}/g, "$1••••").replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer ••••");
}
