// Launcher helper: waits until the app answers, then opens the browser.
import { exec } from "node:child_process";
const url = "http://localhost:3000";
const opener = process.platform === "darwin" ? "open" : process.platform === "win32" ? 'start ""' : "xdg-open";
for (let i = 0; i < 180; i++) {
  try {
    const r = await fetch("http://127.0.0.1:3000/api/health");
    if (r.ok) {
      await fetch("http://127.0.0.1:3000/").catch(() => {}); // warm up the first page
      console.log(`\n  ✓ Ready: ${url}  (opening your browser)\n`);
      exec(`${opener} ${url}`);
      process.exit(0);
    }
  } catch { /* not up yet */ }
  await new Promise((r) => setTimeout(r, 1000));
}
console.log(`\n  Still starting after 3 minutes. Open ${url} yourself, or see TROUBLESHOOTING.md.\n`);
