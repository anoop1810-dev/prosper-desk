/** Every number on screen goes through here: 1,240 not 1240. */
export const money = (n: number, sign = false) => {
  const s = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${n < 0 ? "−" : sign && n > 0 ? "+" : ""}$${s}`;
};
export const money0 = (n: number, sign = false) => {
  const s = Math.abs(Math.round(n)).toLocaleString("en-US");
  return `${n < 0 ? "−" : sign && n > 0 ? "+" : ""}$${s}`;
};
export const price = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const int = (n: number) => Math.round(n).toLocaleString("en-US");
export const pct = (n: number, digits = 1, sign = false) => `${n < 0 ? "−" : sign && n > 0 ? "+" : ""}${Math.abs(n).toFixed(digits)}%`;
export const rr = (n: number, sign = true) => `${n < 0 ? "−" : sign && n > 0 ? "+" : ""}${Math.abs(n).toFixed(2)}R`;
export const tone = (n: number) => (n > 0 ? "text-up" : n < 0 ? "text-down" : "text-text-2");

export function dateLabel(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

export function timeET(ms: number) {
  return new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
}
