/**
 * US market time helpers. The market runs on New York time (ET), so every
 * "9:30" in this app means 9:30 in New York, wherever the member lives.
 */
const TZ = "America/New_York";
export const CANDLE_MS = 5 * 60 * 1000;

const fmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short",
});

/** Break a unix ms time into New York date/time parts. */
export function etParts(ms: number) {
  const p = Object.fromEntries(fmt.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    hour: Number(p.hour), minute: Number(p.minute), weekday: p.weekday as string,
  };
}

/** Unix ms for a New York wall-clock time on a date ("2026-11-27", 9, 30). */
export function etTime(date: string, hour: number, minute: number): number {
  const [y, m, d] = date.split("-").map(Number);
  let guess = Date.UTC(y, m - 1, d, hour + 5, minute); // ET is UTC-5 or UTC-4
  for (let i = 0; i < 2; i++) {
    const p = etParts(guess);
    const diff = (hour * 60 + minute) - (p.hour * 60 + p.minute);
    const dayDiff = p.date === date ? 0 : p.date < date ? 1440 : -1440;
    guess += (diff + dayDiff) * 60000;
  }
  return guess;
}

export const sessionOpen = (date: string) => etTime(date, 9, 30);
export const sessionClose = (date: string) => etTime(date, 16, 0);

/** "10:35" style label in New York time. */
export function etClock(ms: number): string {
  const p = etParts(ms);
  const h12 = ((p.hour + 11) % 12) + 1;
  return `${h12}:${String(p.minute).padStart(2, "0")} ${p.hour < 12 ? "AM" : "PM"}`;
}

export const isWeekday = (date: string) => {
  const wd = etParts(etTime(date, 12, 0)).weekday;
  return wd !== "Sat" && wd !== "Sun";
};

/** Previous weekday (ignores market holidays; live data skips them for us). */
export function prevWeekday(date: string): string {
  let t = etTime(date, 12, 0) - 86400000;
  while (!isWeekday(etParts(t).date)) t -= 86400000;
  return etParts(t).date;
}
