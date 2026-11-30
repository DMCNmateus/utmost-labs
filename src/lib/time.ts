// Recorte de dia e hora no fuso do painel.

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    });
    fmtCache.set(tz, f);
  }
  return f;
}

export type LocalParts = { date: string; hour: number };

const partsCache = new Map<string, LocalParts>();

/** Converte um instante (ms UTC) pra data e hora locais no fuso dado. Cacheado por hora. */
export function localize(t: number, tz: string): LocalParts {
  // Cache por bloco de 15 min: cobre fusos com meia hora e 45 min.
  const bucket = Math.floor(t / 900_000);
  const key = tz + "|" + bucket;
  const hit = partsCache.get(key);
  if (hit) return hit;
  const p = fmt(tz).formatToParts(new Date(bucket * 900_000));
  const get = (type: string) => p.find((x) => x.type === type)?.value ?? "00";
  const res = {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    hour: Number(get("hour")) % 24,
  };
  if (partsCache.size > 200_000) partsCache.clear();
  partsCache.set(key, res);
  return res;
}

export function todayIn(tz: string, now = Date.now()): string {
  return localize(now, tz).date;
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

export function diffDays(a: string, b: string): number {
  const [y1, m1, d1] = a.split("-").map(Number);
  const [y2, m2, d2] = b.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

/** Diferença do fuso pra UTC agora, em texto (ex.: UTC−3). */
export function utcOffsetLabel(tz: string, now = Date.now()): string {
  try {
    const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortOffset" })
      .formatToParts(new Date(now))
      .find((x) => x.type === "timeZoneName")?.value;
    if (!p || p === "GMT") return "UTC";
    return p.replace("GMT", "UTC").replace("-", "−");
  } catch {
    return tz;
  }
}

export type PeriodPreset = "today" | "yesterday" | "7d" | "30d" | "custom";

export type Period = { preset: PeriodPreset; start: string; end: string };

export type ResolvedPeriod = {
  start: string;
  end: string;
  prevStart: string;
  prevEnd: string;
  days: number;
  /** Em "Hoje", o período anterior (ontem) é cortado na mesma hora, pra comparar igual com igual. */
  prevMaxHour: number | null;
};

export function resolvePeriod(p: Period, tz: string, now = Date.now()): ResolvedPeriod {
  const today = todayIn(tz, now);
  let start = today;
  let end = today;
  if (p.preset === "yesterday") start = end = addDays(today, -1);
  else if (p.preset === "7d") start = addDays(today, -6);
  else if (p.preset === "30d") start = addDays(today, -29);
  else if (p.preset === "custom") {
    start = p.start <= p.end ? p.start : p.end;
    end = p.start <= p.end ? p.end : p.start;
  }
  const days = diffDays(start, end) + 1;
  const prevMaxHour = p.preset === "today" ? localize(now, tz).hour : null;
  return { start, end, prevStart: addDays(start, -days), prevEnd: addDays(start, -1), days, prevMaxHour };
}

export const TIMEZONES = [
  { id: "America/Sao_Paulo", label: "São Paulo (Brasília)" },
  { id: "America/Manaus", label: "Manaus" },
  { id: "America/New_York", label: "Nova York" },
  { id: "America/Los_Angeles", label: "Los Angeles" },
  { id: "Europe/Lisbon", label: "Lisboa" },
  { id: "UTC", label: "UTC" },
];

/** Diferença (ms) entre a hora local no fuso e o UTC, num instante. */
export function tzOffsetMs(t: number, tz: string): number {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(t));
  const g = (k: string) => Number(p.find((x) => x.type === k)?.value ?? 0);
  const asUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour") % 24, g("minute"), g("second"));
  return asUtc - Math.floor(t / 1000) * 1000;
}

/** Converte "data + hora no fuso tz" pro instante UTC (ms). Trata horário de verão. */
export function zonedToUtc(date: string, hour: number, tz: string, minute = 0): number {
  const [y, m, d] = date.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, hour, minute);
  let t = guess - tzOffsetMs(guess, tz);
  t = guess - tzOffsetMs(t, tz);
  return t;
}
