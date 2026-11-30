import type { Currency } from "./types";

export const NO_DATA = "sem dados";

const moneyFmt = new Map<string, Intl.NumberFormat>();
export function money(v: number | null | undefined, cur: Currency, compact = false): string {
  if (v === null || v === undefined || Number.isNaN(v)) return NO_DATA;
  const key = cur + (compact ? "c" : "");
  let f = moneyFmt.get(key);
  if (!f) {
    f = new Intl.NumberFormat(cur === "BRL" ? "pt-BR" : "en-US", {
      style: "currency",
      currency: cur,
      maximumFractionDigits: compact ? 0 : 2,
      minimumFractionDigits: compact ? 0 : 2,
    });
    moneyFmt.set(key, f);
  }
  return f.format(v);
}

export function int(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return NO_DATA;
  return new Intl.NumberFormat("pt-BR").format(Math.round(v));
}

export function ratio(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return NO_DATA;
  return v.toFixed(digits).replace(".", ",") + "x";
}

export function pct(v: number | null | undefined, digits = 0): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return NO_DATA;
  return (v * 100).toFixed(digits).replace(".", ",") + "%";
}

export function dateBR(date: string): string {
  if (!date) return "";
  const [y, m, d] = date.split("-");
  return `${d}/${m}/${y}`;
}

export function dateTimeIn(t: number, tz: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: tz,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(t));
}

export function timeIn(t: number, tz: string): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(new Date(t));
}
