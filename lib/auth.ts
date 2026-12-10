/**
 * PASSWORD GATE · on when APP_PASSWORD is set (always set it in the cloud).
 * The session cookie holds a hash of the password, never the password itself.
 * Changing APP_PASSWORD logs every browser out. Works in middleware and routes.
 */
export const SESSION_COOKIE = "dt_session";

export async function sessionToken(password: string): Promise<string> {
  const data = new TextEncoder().encode(`prosper-desk-session:v1:${password}`);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Compares without leaking how many characters matched. */
export function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
