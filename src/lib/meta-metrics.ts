import type { Dataset } from "./types";
import { adOffer, indexOf, type EntityRow, type Filters } from "./metrics";

// Métricas do Meta (alcance, cliques, eventos do pixel) por anúncio, somadas pra cima,
// e as taxas do funil. Os dias aqui são os dias da conta de anúncio, porque o Meta
// não entrega eventos do pixel quebrados por hora.

export type MetaAgg = {
  impressions: number;
  linkClicks: number;
  landingPageViews: number;
  initiateCheckouts: number;
  pixelPurchases: number;
  pixelPurchaseValue: number;
  actions: Record<string, number>;
  /** quantos dias/anúncios tinham cada campo (0 = sem dados, nunca zero inventado) */
  has: { impressions: boolean; linkClicks: boolean; lpv: boolean; ic: boolean; purchases: boolean };
};

export function emptyMetaAgg(): MetaAgg {
  return {
    impressions: 0, linkClicks: 0, landingPageViews: 0, initiateCheckouts: 0, pixelPurchases: 0, pixelPurchaseValue: 0, actions: {},
    has: { impressions: false, linkClicks: false, lpv: false, ic: false, purchases: false },
  };
}

export function addMetaAgg(t: MetaAgg, r: MetaAgg) {
  t.impressions += r.impressions;
  t.linkClicks += r.linkClicks;
  t.landingPageViews += r.landingPageViews;
  t.initiateCheckouts += r.initiateCheckouts;
  t.pixelPurchases += r.pixelPurchases;
  t.pixelPurchaseValue += r.pixelPurchaseValue;
  for (const [k, v] of Object.entries(r.actions)) t.actions[k] = (t.actions[k] ?? 0) + v;
  t.has.impressions ||= r.has.impressions;
  t.has.linkClicks ||= r.has.linkClicks;
  t.has.lpv ||= r.has.lpv;
  t.has.ic ||= r.has.ic;
  t.has.purchases ||= r.has.purchases;
}

export type MetaMetrics = { ad: Map<string, MetaAgg>; adset: Map<string, MetaAgg>; campaign: Map<string, MetaAgg>; total: MetaAgg };

export function metaMetrics(ds: Dataset, f: Filters, range?: { start: string; end: string }): MetaMetrics {
  const idx = indexOf(ds);
  const start = range?.start ?? f.period.start;
  const end = range?.end ?? f.period.end;
  const ad = new Map<string, MetaAgg>();
  for (const r of ds.insights) {
    if (r.date < start || r.date > end) continue;
    const acc = idx.adToAccount.get(r.adId);
    if (!acc || idx.accountPlatform.get(acc) !== f.platform) continue;
    if (f.accountId !== "all" && acc !== f.accountId) continue;
    if (f.offerId !== "all" && adOffer(ds, r.adId) !== f.offerId) continue;
    let a = ad.get(r.adId);
    if (!a) ad.set(r.adId, (a = emptyMetaAgg()));
    a.impressions += r.impressions ?? 0;
    a.linkClicks += r.linkClicks ?? 0;
    a.landingPageViews += r.landingPageViews ?? 0;
    a.initiateCheckouts += r.initiateCheckouts ?? 0;
    a.pixelPurchases += r.purchases ?? 0;
    a.pixelPurchaseValue += r.purchaseValue ?? 0;
    for (const [k, v] of Object.entries(r.actions ?? {})) a.actions[k] = (a.actions[k] ?? 0) + v;
    a.has.impressions ||= r.impressions !== null;
    // o Meta omite o evento quando é zero; com a linha do dia presente, zero é zero de verdade
    a.has.linkClicks = true;
    a.has.lpv = true;
    a.has.ic = true;
    a.has.purchases = true;
  }
  const adset = new Map<string, MetaAgg>();
  const campaign = new Map<string, MetaAgg>();
  const total = emptyMetaAgg();
  const get = (m: Map<string, MetaAgg>, k: string) => {
    let x = m.get(k);
    if (!x) m.set(k, (x = emptyMetaAgg()));
    return x;
  };
  for (const [adId, r] of ad) {
    const as = idx.adToAdset.get(adId);
    if (!as) continue;
    addMetaAgg(get(adset, as), r);
    addMetaAgg(get(campaign, idx.adsetToCampaign.get(as) ?? ""), r);
    addMetaAgg(total, r);
  }
  return { ad, adset, campaign, total };
}

// ---------- métricas disponíveis (colunas e métricas personalizadas) ----------

export type MetricFormat = "money" | "int" | "pct" | "ratio";

export type MetricCtx = {
  e: EntityRow | undefined;
  m: MetaAgg | undefined;
  reach: { reach: number; frequency: number } | undefined;
};

export type MetricDef = { key: string; label: string; format: MetricFormat; get: (c: MetricCtx) => number | null; group: string };

const div = (a: number | null, b: number | null) => (a === null || b === null || !b ? null : a / b);
const ent = (c: MetricCtx, k: keyof EntityRow) => {
  if (!c.e || (c.e.spend === 0 && c.e.allSales === 0)) return null;
  const v = c.e[k];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
};
const meta = (c: MetricCtx, k: "impressions" | "linkClicks" | "landingPageViews" | "initiateCheckouts" | "pixelPurchases" | "pixelPurchaseValue") => {
  if (!c.m) return null;
  if (k === "impressions" && !c.m.has.impressions) return null;
  return c.m[k];
};

export const BASE_METRICS: MetricDef[] = [
  { key: "spend", label: "Gasto", format: "money", group: "Resultado", get: (c) => ent(c, "spend") },
  { key: "mainSales", label: "Vendas", format: "int", group: "Resultado", get: (c) => ent(c, "mainSales") },
  { key: "revenue", label: "Faturamento", format: "money", group: "Resultado", get: (c) => ent(c, "revenue") },
  { key: "cpa", label: "CPA", format: "money", group: "Resultado", get: (c) => ent(c, "cpa") },
  { key: "roas", label: "ROAS", format: "ratio", group: "Resultado", get: (c) => ent(c, "roas") },
  { key: "roi", label: "ROI", format: "ratio", group: "Resultado", get: (c) => ent(c, "roi") },
  { key: "profit", label: "Lucro", format: "money", group: "Resultado", get: (c) => ent(c, "profit") },

  { key: "reach", label: "Alcance", format: "int", group: "Meta", get: (c) => c.reach?.reach ?? null },
  { key: "frequency", label: "Frequência", format: "ratio", group: "Meta", get: (c) => c.reach?.frequency ?? null },
  { key: "impressions", label: "Impressões", format: "int", group: "Meta", get: (c) => meta(c, "impressions") },
  { key: "cpm", label: "CPM", format: "money", group: "Meta", get: (c) => { const v = div(ent(c, "spend"), meta(c, "impressions")); return v === null ? null : v * 1000; } },
  { key: "linkClicks", label: "Cliques no link", format: "int", group: "Meta", get: (c) => meta(c, "linkClicks") },
  { key: "ctr", label: "CTR (link)", format: "pct", group: "Meta", get: (c) => div(meta(c, "linkClicks"), meta(c, "impressions")) },
  { key: "cpc", label: "CPC (link)", format: "money", group: "Meta", get: (c) => div(ent(c, "spend"), meta(c, "linkClicks")) },

  { key: "lpv", label: "Visualização da página", format: "int", group: "Pixel", get: (c) => meta(c, "landingPageViews") },
  { key: "ic", label: "Finalização de compra", format: "int", group: "Pixel", get: (c) => meta(c, "initiateCheckouts") },
  { key: "pixelPurchases", label: "Compras (pixel)", format: "int", group: "Pixel", get: (c) => meta(c, "pixelPurchases") },
  { key: "costPerLpv", label: "Custo por visualização", format: "money", group: "Pixel", get: (c) => div(ent(c, "spend"), meta(c, "landingPageViews")) },
  { key: "costPerIc", label: "Custo por finalização", format: "money", group: "Pixel", get: (c) => div(ent(c, "spend"), meta(c, "initiateCheckouts")) },

  { key: "connectRate", label: "Carregamento da página", format: "pct", group: "Taxas", get: (c) => div(meta(c, "landingPageViews"), meta(c, "linkClicks")) },
  { key: "icRate", label: "Taxa de finalização", format: "pct", group: "Taxas", get: (c) => div(meta(c, "initiateCheckouts"), meta(c, "landingPageViews")) },
  { key: "pageConv", label: "Conversão da página", format: "pct", group: "Taxas", get: (c) => div(ent(c, "mainSales"), meta(c, "landingPageViews")) },
  { key: "checkoutConv", label: "Conversão do checkout", format: "pct", group: "Taxas", get: (c) => div(ent(c, "mainSales"), meta(c, "initiateCheckouts")) },
];

export type CustomMetric = { id: string; name: string; num: string; den: string; format: MetricFormat };

/** Uma métrica personalizada é uma divisão entre duas métricas (ou eventos do pixel "action:tipo"). */
export function valueOf(key: string, c: MetricCtx): number | null {
  if (key.startsWith("action:")) {
    if (!c.m) return null;
    return c.m.actions[key.slice(7)] ?? 0;
  }
  return BASE_METRICS.find((m) => m.key === key)?.get(c) ?? null;
}

export function customDef(cm: CustomMetric): MetricDef {
  return {
    key: `custom:${cm.id}`,
    label: cm.name,
    format: cm.format,
    group: "Personalizadas",
    get: (c) => div(valueOf(cm.num, c), valueOf(cm.den, c)),
  };
}

export const DEFAULT_COLUMNS = ["spend", "linkClicks", "lpv", "connectRate", "ic", "icRate", "mainSales", "pageConv", "cpa", "roas", "profit"];
