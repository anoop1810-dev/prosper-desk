// QA helper: screenshots every screen at 1440px and 390px into docs/screenshots/.
// Usage: start the app, then `npm run screens`. Needs Google Chrome installed.
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE_URL || "http://127.0.0.1:3000";
const OUT = "docs/screenshots";
const PAGES = [["today", "/"], ["positions", "/positions"], ["journal", "/journal"], ["backtest", "/backtest"], ["settings", "/settings"]];
const WIDTHS = [[1440, 900], [390, 844]];

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", executablePath: process.env.CHROME_PATH || undefined, args: ["--no-sandbox"] });
for (const [w, h] of WIDTHS) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  for (const [name, path] of PAGES) {
    await page.goto(BASE + path, { waitUntil: "networkidle" });
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${OUT}/${name}-${w}.png`, fullPage: true });
    console.log(`saved ${OUT}/${name}-${w}.png`);
  }
  await page.close();
}
await browser.close();
