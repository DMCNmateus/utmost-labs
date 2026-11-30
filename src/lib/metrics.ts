import type { Currency, Dataset, Sale, Settings } from "./types";
import { localize, type ResolvedPeriod } from "./time";

// ---------- moeda ----------

/** Cotação USD→BRL do dia; se faltar o dia, usa o dia anterior mais próximo. */
export function fxFor(ds: Dataset, date: string): number | null {
  if (ds.fx[date]) return ds.fx[date];
  const days = Object.keys(ds.fx).sort();
  let best: string | null = null;
  for (const d of days) {
    if (d <= date) best = d;
    else break;
  }
  return best ? ds.fx[best] : days.length ? ds.fx[days[0]] : null;
}

export function convert(
  ds: Dataset,
  amount: number,
  from: Currency,
  to: Currency,
  date: string,
): number {
  if (from === to) return amount;
  const r = fxFor(ds, date);
  if (!r) return NaN;
  return from === "USD" ? amount * r : amount / r;
}

// ---------- filtros ----------

export type Filters = {
  period: ResolvedPeriod;
  accountId: string | "all";
  offerId: string | "all";
  platform: "meta" | "tiktok";
};

type Idx = {
  adToAccount: Map<string, string>;
  adToAdset: Map<string, string>;
  adsetToCampaign: Map<string, string>;
  campaignToAccount: Map<string, string>;
  accountCurrency: Map<string, Currency>;
  productById: Map<string, Dataset["products"][number]>;
  accountPlatform: Map<string, string>;
};

const idxCache = new WeakMap<Dataset, Idx>();
export function indexOf(ds: Dataset): Idx {
  const hit = idxCache.get(ds);
  if (hit) return hit;
  const adsetToCampaign = new Map(ds.adsets.map((a) => [a.id, a.campaignId]));
  const campaignToAccount = new Map(ds.campaigns.map((c) => [c.id, c.accountId]));
  const adToAdset = new Map(ds.ads.map((a) => [a.id, a.adsetId]));
  const adToAccount = new Map(
    ds.ads.map((a) => [a.id, campaignToAccount.get(adsetToCampaign.get(a.adsetId) ?? "") ?? ""]),
  );
  const idx: Idx = {
    adToAccount,
    adToAdset,
    adsetToCampaign,
    campaignToAccount,
    accountCurrency: new Map(ds.accounts.map((a) => [a.id, a.currency])),
    accountPlatform: new Map(ds.accounts.map((a) => [a.id, a.platform])),
    productById: new Map(ds.products.map((p) => [p.id, p])),
  };
  idxCache.set(ds, idx);
  return idx;
}

function inRange(date: string, start: string, end: string) {
  return date >= start && date <= end;
}

function saleOffer(ds: Dataset, s: Sale) {
  return indexOf(ds).productById.get(s.productId)?.offerId ?? null;
}

function saleMatches(ds: Dataset, s: Sale, f: Filters) {
  const idx = indexOf(ds);
  if (f.offerId !== "all" && saleOffer(ds, s) !== f.offerId) return false;
  if (f.accountId !== "all") {
    if (!s.adId || idx.adToAccount.get(s.adId) !== f.accountId) return false;
  }
  if (s.adId) {
    const acc = idx.adToAccount.get(s.adId);
    if (acc && idx.accountPlatform.get(acc) !== f.platform) return false;
  }
  return true;
}

function spendMatches(ds: Dataset, adId: string, f: Filters) {
  const idx = indexOf(ds);
  const acc = idx.adToAccount.get(adId);
  if (!acc) return false;
  if (idx.accountPlatform.get(acc) !== f.platform) return false;
  if (f.accountId !== "all" && acc !== f.accountId) return false;
  if (f.offerId !== "all") {
    const off = adOffer(ds, adId);
    if (off !== f.offerId) return false;
  }
  return true;
}

const adOfferCache = new WeakMap<Dataset, Map<string, string | null>>();
/** A oferta de um anúncio vem do código no nome (ATLAS.L08…) ou do nome da campanha. */
export function adOffer(ds: Dataset, adId: string): string | null {
  let m = adOfferCache.get(ds);
  if (!m) {
    m = new Map();
    const idx = indexOf(ds);
    const campaignName = new Map(ds.campaigns.map((c) => [c.id, c.name.toUpperCase()]));
    for (const ad of ds.ads) {
      const camp = campaignName.get(idx.adsetToCampaign.get(ad.adsetId) ?? "") ?? "";
      const name = ad.name.toUpperCase();
      const offer =
        ds.offers.find((o) => name.startsWith(o.code + ".") || name.startsWith(o.code + " "))
        ?? ds.offers.find((o) => camp.startsWith(o.code));
      m.set(ad.id, offer?.id ?? null);
    }
    adOfferCache.set(ds, m);
  }
  return m.get(adId) ?? null;
}

// ---------- totais ----------

export type Money = number | null;

export type Totals = {
  revenue: Money; // faturamento: aprovadas − reembolsos − chargebacks
  gross: Money;
  net: Money; // líquido recebido
  fees: Money;
  spend: Money;
  adTax: Money;
  revenueTax: Money;
  fixedCost: Money;
  profit: Money;
  roas: number | null;
  roi: number | null;
  mainSales: number | null;
  allSales: number | null;
  cpa: Money;
  aov: Money;
  refunds: { count: number; value: number } | null;
  chargebacks: { count: number; value: number } | null;
};

type Acc = {
  gross: number;
  net: number;
  fees: number;
  refundGross: number;
  refundNet: number;
  mainSales: number;
  allSales: number;
  refunds: number;
  refundValue: number;
  chargebacks: number;
  chargebackValue: number;
  spend: number;
  spendRows: number;
};

function emptyAcc(): Acc {
  return {
    gross: 0, net: 0, fees: 0, refundGross: 0, refundNet: 0, mainSales: 0, allSales: 0,
    refunds: 0, refundValue: 0, chargebacks: 0, chargebackValue: 0, spend: 0, spendRows: 0,
  };
}

function finish(a: Acc, settings: Settings, hasSales: boolean, hasSpend: boolean): Totals {
  const revenue = hasSales ? a.gross - a.refundGross : null;
  const net = hasSales ? a.net - a.refundNet : null;
  const spend = hasSpend ? a.spend : null;
  const adTax = spend === null ? null : spend * (settings.adTaxPct / 100);
  const revenueTax = revenue === null ? null : revenue * (settings.revenueTaxPct / 100);
  const fixedCost = hasSales ? a.mainSales * settings.costPerSale : null;
  const profit =
    net === null || spend === null
      ? null
      : net - spend - (adTax ?? 0) - (revenueTax ?? 0) - (fixedCost ?? 0);
  return {
    revenue,
    gross: hasSales ? a.gross : null,
    net,
    fees: hasSales ? a.fees : null,
    spend,
    adTax,
    revenueTax,
    fixedCost,
    profit,
    roas: revenue !== null && spend ? revenue / spend : null,
    roi: profit !== null && spend ? profit / spend : null,
    mainSales: hasSales ? a.mainSales : null,
    allSales: hasSales ? a.allSales : null,
    cpa: spend !== null && hasSales && a.mainSales > 0 ? spend / a.mainSales : null,
    aov: hasSales && a.mainSales > 0 && revenue !== null ? revenue / a.mainSales : null,
    refunds: hasSales ? { count: a.refunds, value: a.refundValue } : null,
    chargebacks: hasSales ? { count: a.chargebacks, value: a.chargebackValue } : null,
  };
}

export type Summary = {
  totals: Totals;
  prev: Totals;
  salesByHour: number[];
  revenueByHour: number[];
  funnel: { checkouts: number | null; purchases: number | null; upsell1: number | null; upsell2: number | null };
  attribution: { attributed: number; total: number; pct: number | null };
  fxUsed: { date: string; rate: number } | null;
};

function hasSalesSource(ds: Dataset) {
  return ds.sources.hotmart || ds.sources.cartpanda;
}

/** Soma vendas e gasto de um período, já no fuso e na moeda do painel. */
function accumulate(
  ds: Dataset,
  f: Filters,
  settings: Settings,
  start: string,
  end: string,
  onSale?: (s: Sale, hour: number, grossDisp: number) => void,
  maxHour: number | null = null,
): Acc {
  const a = emptyAcc();
  const idx = indexOf(ds);
  const tz = settings.timezone;
  const cur = settings.currency;

  for (const s of ds.sales) {
    if (!saleMatches(ds, s, f)) continue;
    const prod = idx.productById.get(s.productId);
    const ap = localize(s.approvedAt, tz);
    if (inRange(ap.date, start, end) && (maxHour === null || ap.hour <= maxHour)) {
      const g = convert(ds, s.gross, s.currency, cur, ap.date);
      const n = convert(ds, s.net ?? NaN, s.currency, cur, ap.date);
      a.gross += g;
      a.net += n;
      a.fees += convert(ds, s.fee ?? NaN, s.currency, cur, ap.date);
      a.allSales += 1;
      if ((prod?.role ?? "main") === "main") a.mainSales += 1;
      onSale?.(s, ap.hour, g);
    }
    if (s.refundedAt !== null && s.status !== "approved") {
      const rd = localize(s.refundedAt, tz);
      if (inRange(rd.date, start, end) && (maxHour === null || rd.hour <= maxHour)) {
        const g = convert(ds, s.gross, s.currency, cur, rd.date);
        a.refundGross += g;
        a.refundNet += convert(ds, s.net ?? NaN, s.currency, cur, rd.date);
        if (s.status === "refunded") {
          a.refunds += 1;
          a.refundValue += g;
        } else {
          a.chargebacks += 1;
          a.chargebackValue += g;
        }
      }
    }
  }

  for (const r of ds.spend) {
    const lp = localize(r.t, tz);
    if (!inRange(lp.date, start, end)) continue;
    if (maxHour !== null && lp.hour > maxHour) continue;
    if (!spendMatches(ds, r.adId, f)) continue;
    const accCur = idx.accountCurrency.get(idx.adToAccount.get(r.adId) ?? "") ?? "BRL";
    a.spend += convert(ds, r.spend, accCur, cur, lp.date);
    a.spendRows += 1;
  }
  return a;
}

export function summarize(ds: Dataset, f: Filters, settings: Settings): Summary {
  const salesByHour = new Array(24).fill(0);
  const revenueByHour = new Array(24).fill(0);
  let attributed = 0;
  let totalMain = 0;
  const idx = indexOf(ds);
  const p = f.period;

  const a = accumulate(ds, f, settings, p.start, p.end, (s, hour, g) => {
    const role = idx.productById.get(s.productId)?.role;
    revenueByHour[hour] += g;
    if ((role ?? "main") === "main") {
      salesByHour[hour] += 1;
      totalMain += 1;
      if (s.adId) attributed += 1;
    }
  });
  const prevA = accumulate(ds, f, settings, p.prevStart, p.prevEnd, undefined, p.prevMaxHour);

  const hasSales = hasSalesSource(ds);
  const platformSpend = f.platform === "meta" ? ds.sources.meta : ds.sources.tiktok;

  // Funil: checkout iniciado → compra → upsell 1 → upsell 2
  let upsell1 = 0;
  let upsell2 = 0;
  for (const s of ds.sales) {
    if (!saleMatches(ds, s, f)) continue;
    const d = localize(s.approvedAt, settings.timezone).date;
    if (!inRange(d, p.start, p.end)) continue;
    const role = idx.productById.get(s.productId)?.role;
    if (role === "upsell1") upsell1 += 1;
    if (role === "upsell2") upsell2 += 1;
  }
  let checkouts = 0;
  for (const c of ds.checkouts) {
    if (f.offerId !== "all" && c.offerId !== f.offerId) continue;
    const d = localize(c.t, settings.timezone).date;
    if (inRange(d, p.start, p.end)) checkouts += 1;
  }

  const fxRate = fxFor(ds, p.end);

  return {
    totals: finish(a, settings, hasSales, platformSpend),
    prev: finish(prevA, settings, hasSales, platformSpend),
    salesByHour,
    revenueByHour,
    funnel: {
      checkouts: ds.checkouts.length || ds.sources.cartpanda ? checkouts : null,
      purchases: hasSales ? a.mainSales : null,
      upsell1: hasSales ? upsell1 : null,
      upsell2: hasSales ? upsell2 : null,
    },
    attribution: {
      attributed,
      total: totalMain,
      pct: totalMain ? attributed / totalMain : null,
    },
    fxUsed: fxRate ? { date: p.end, rate: fxRate } : null,
  };
}

// ---------- por campanha / conjunto / anúncio ----------

export type EntityRow = {
  spend: number;
  mainSales: number;
  allSales: number;
  revenue: number;
  net: number;
  profit: number;
  roas: number | null;
  roi: number | null;
  cpa: number | null;
};

export type EntityMetrics = {
  ad: Map<string, EntityRow>;
  adset: Map<string, EntityRow>;
  campaign: Map<string, EntityRow>;
};

function emptyRow(): EntityRow {
  return { spend: 0, mainSales: 0, allSales: 0, revenue: 0, net: 0, profit: 0, roas: null, roi: null, cpa: null };
}

export function finalizeRow(r: EntityRow, settings: Settings) {
  const adTax = r.spend * (settings.adTaxPct / 100);
  const revTax = r.revenue * (settings.revenueTaxPct / 100);
  r.profit = r.net - r.spend - adTax - revTax - r.mainSales * settings.costPerSale;
  r.roas = r.spend > 0 ? r.revenue / r.spend : null;
  r.roi = r.spend > 0 ? r.profit / r.spend : null;
  r.cpa = r.mainSales > 0 ? r.spend / r.mainSales : null;
  return r;
}

/** Métricas por anúncio somadas pra cima (conjunto e campanha). */
export function entityMetrics(
  ds: Dataset,
  f: Filters,
  settings: Settings,
  range?: { start: string; end: string },
): EntityMetrics {
  const idx = indexOf(ds);
  const tz = settings.timezone;
  const cur = settings.currency;
  const start = range?.start ?? f.period.start;
  const end = range?.end ?? f.period.end;
  const ad = new Map<string, EntityRow>();
  const get = (m: Map<string, EntityRow>, k: string) => {
    let r = m.get(k);
    if (!r) m.set(k, (r = emptyRow()));
    return r;
  };

  for (const r of ds.spend) {
    const lp = localize(r.t, tz);
    if (!inRange(lp.date, start, end)) continue;
    if (!spendMatches(ds, r.adId, f)) continue;
    const accCur = idx.accountCurrency.get(idx.adToAccount.get(r.adId) ?? "") ?? "BRL";
    get(ad, r.adId).spend += convert(ds, r.spend, accCur, cur, lp.date);
  }
  for (const s of ds.sales) {
    if (!s.adId) continue;
    if (!saleMatches(ds, s, f)) continue;
    const role = idx.productById.get(s.productId)?.role;
    const ap = localize(s.approvedAt, tz);
    const row = get(ad, s.adId);
    if (inRange(ap.date, start, end)) {
      row.revenue += convert(ds, s.gross, s.currency, cur, ap.date);
      row.net += convert(ds, s.net ?? NaN, s.currency, cur, ap.date);
      row.allSales += 1;
      if ((role ?? "main") === "main") row.mainSales += 1;
    }
    if (s.refundedAt !== null && s.status !== "approved") {
      const rd = localize(s.refundedAt, tz);
      if (inRange(rd.date, start, end)) {
        row.revenue -= convert(ds, s.gross, s.currency, cur, rd.date);
        row.net -= convert(ds, s.net ?? NaN, s.currency, cur, rd.date);
      }
    }
  }

  const adset = new Map<string, EntityRow>();
  const campaign = new Map<string, EntityRow>();
  for (const [adId, r] of ad) {
    const asId = idx.adToAdset.get(adId);
    if (!asId) continue;
    const cId = idx.adsetToCampaign.get(asId) ?? "";
    for (const target of [get(adset, asId), get(campaign, cId)]) {
      target.spend += r.spend;
      target.mainSales += r.mainSales;
      target.allSales += r.allSales;
      target.revenue += r.revenue;
      target.net += r.net;
    }
  }
  for (const m of [ad, adset, campaign]) for (const r of m.values()) finalizeRow(r, settings);
  return { ad, adset, campaign };
}

export function pctChange(cur: number | null, prev: number | null): number | null {
  if (cur === null || prev === null || prev === 0) return null;
  return (cur - prev) / Math.abs(prev);
}
