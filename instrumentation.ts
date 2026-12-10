/** Runs once when the server starts: starts the background desk runner (Node only). */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startRunner } = await import("./lib/runner");
    startRunner();
  }
}
