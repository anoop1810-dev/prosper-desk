// Launcher helper: exit code 0 = dependencies need installing, 1 = all good.
// `--mark` records the current package-lock so the next launch skips npm install.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const lock = existsSync("package-lock.json") ? readFileSync("package-lock.json") : readFileSync("package.json");
const hash = createHash("sha256").update(lock).digest("hex");
const stamp = "node_modules/.prosper-installed";

if (process.argv.includes("--mark")) { writeFileSync(stamp, hash); process.exit(0); }
const ok = existsSync("node_modules/next/package.json") && existsSync(stamp) && readFileSync(stamp, "utf8").trim() === hash;
process.exit(ok ? 1 : 0);
