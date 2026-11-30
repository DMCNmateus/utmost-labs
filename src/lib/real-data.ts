"use client";

import { createClient } from "@/lib/supabase/client";
import type {
  Ad, AdAccount, AdSet, Campaign, CheckoutEvent, Creative, Currency, Dataset, EntityStatus, Gateway, Leva, Offer, Product, ProductRole, Sale,
} from "./types";

// Lê os dados reais do Supabase (RLS: só o dono) e monta o mesmo formato
// que as telas já usam. Nada aqui é inventado: o que não existe fica vazio.

type Row = Record<string, unknown>;

/** O Supabase devolve no máximo 1000 linhas por chamada: busca em páginas. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Query = any;

async function all(table: string, select: string, filter?: (q: Query) => Query): Promise<Row[]> {
  const supabase = createClient();
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    let q: Query = supabase.from(table).select(select).range(from, from + 999);
    if (filter) q = filter(q);
    const { data, error } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as unknown as Row[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
const cur = (v: unknown): Currency => (String(v ?? "BRL").toUpperCase() === "USD" ? "USD" : "BRL");
// Situações de entrega que só existem com o interruptor ligado (o próprio objeto está ACTIVE).
const ON_DELIVERY = new Set(["ACTIVE", "CAMPAIGN_PAUSED", "ADSET_PAUSED", "WITH_ISSUES", "IN_PROCESS", "PENDING_REVIEW", "PREAPPROVED", "PENDING_BILLING_INFO"]);
/** Liga/desliga: usa o status escolhido; linhas antigas sem ele deduzem pela situação de entrega. */
const onOff = (configured: unknown, effective: unknown): EntityStatus =>
  configured ? (String(configured).toUpperCase() === "ACTIVE" ? "ACTIVE" : "PAUSED") : ON_DELIVERY.has(String(effective ?? "").toUpperCase()) ? "ACTIVE" : "PAUSED";

export async function loadRealDataset(): Promise<Dataset> {
  const [accRows, status_] = await Promise.all([
    all("ad_accounts", "id,name,platform,currency,timezone,tracked,last_synced_at"),
    fetch("/api/status").then((r) => (r.ok ? r.json() : null)).catch(() => null) as Promise<{ hotmartHottok?: boolean; cartpandaKey?: boolean } | null>,
  ]);
  const tracked = accRows.filter((a) => a.tracked);
  const trackedIds = tracked.map((a) => String(a.id));
  const inTracked = (q: Query) => q.in("account_id", trackedIds.length ? trackedIds : ["-"]);

  const [camps, sets, adRows, spendRows, insightRows, offers, products, sales, checkouts, fx, levas, creatives] = await Promise.all([
    all("campaigns", "id,account_id,name,status,configured_status,daily_budget", inTracked),
    all("adsets", "id,campaign_id,name,status,configured_status,daily_budget", inTracked),
    all("ads", "id,adset_id,name,status,configured_status,thumbnail_url,image_url,video_id,creative_title,creative_body", inTracked),
    all("ad_spend_hourly", "ad_id,hour_start,spend", inTracked),
    all(
      "ad_insights_daily",
      "ad_id,date,spend,impressions,reach,link_clicks,landing_page_views,initiate_checkouts,purchases,purchase_value,actions",
      inTracked,
    ),
    all("offers", "id,code,name"),
    all("products", "id,offer_id,name,role,price,currency"),
    all("sales", "id,gateway,transaction_id,approved_at,refunded_at,product_id,gross,net,fee,currency,status,buyer_email,campaign_id,adset_id,ad_id,parent_sale_id"),
    all("checkout_events", "occurred_at,product_id,gateway"),
    all("fx_rates", "date,usd_brl"),
    all("levas", "id,offer_id,code,name,created_on,manual_finished"),
    all("creatives", "code,offer_id,leva_id,hook,copy,format,copywriter,editor,video_url"),
  ]);

  // a sincronização com o Meta está falhando? (pra avisar na tela em vez de mostrar gasto parado)
  const runs = await all("sync_runs", "started_at,ok,message", (q) => q.eq("source", "meta").order("started_at", { ascending: false }).limit(200));
  let syncProblem: { since: number; message: string } | null = null;
  if (runs.length && runs[0].ok === false) {
    let since = Date.parse(String(runs[0].started_at));
    for (const r of runs) {
      if (r.ok === false) since = Date.parse(String(r.started_at));
      else break;
    }
    syncProblem = { since, message: String(runs[0].message ?? "") };
  }

  const productOffer = new Map(products.map((p) => [String(p.id), str(p.offer_id)]));
  const lastSync = tracked.map((a) => (a.last_synced_at ? Date.parse(String(a.last_synced_at)) : 0)).reduce((m, v) => Math.max(m, v), 0);

  return {
    isSample: false,
    lastSyncAt: lastSync || null,
    syncProblem,
    accounts: tracked.map<AdAccount>((a) => ({
      id: String(a.id), name: String(a.name), platform: a.platform === "tiktok" ? "tiktok" : "meta", currency: cur(a.currency), timezone: String(a.timezone),
    })),
    campaigns: camps.map<Campaign>((c) => ({ id: String(c.id), accountId: String(c.account_id), name: String(c.name), status: onOff(c.configured_status, c.status), delivery: str(c.status), dailyBudget: n(c.daily_budget) })),
    adsets: sets.map<AdSet>((s) => ({ id: String(s.id), campaignId: String(s.campaign_id), name: String(s.name), status: onOff(s.configured_status, s.status), delivery: str(s.status), dailyBudget: n(s.daily_budget) })),
    ads: adRows.map<Ad>((a) => ({
      id: String(a.id),
      adsetId: String(a.adset_id),
      name: String(a.name),
      status: onOff(a.configured_status, a.status),
      delivery: str(a.status),
      thumbnailUrl: str(a.thumbnail_url),
      imageUrl: str(a.image_url),
      videoId: str(a.video_id),
      creativeTitle: str(a.creative_title),
      creativeBody: str(a.creative_body),
    })),
    spend: spendRows.map((r) => ({ adId: String(r.ad_id), t: Date.parse(String(r.hour_start)), spend: Number(r.spend) })),
    insights: insightRows.map((r) => ({
      adId: String(r.ad_id),
      date: String(r.date),
      spend: Number(r.spend ?? 0),
      impressions: n(r.impressions),
      reach: n(r.reach),
      linkClicks: n(r.link_clicks),
      landingPageViews: n(r.landing_page_views),
      initiateCheckouts: n(r.initiate_checkouts),
      purchases: n(r.purchases),
      purchaseValue: n(r.purchase_value),
      actions: (r.actions as Record<string, number> | null) ?? null,
    })),
    offers: offers.map<Offer>((o) => ({ id: String(o.id), code: String(o.code), name: String(o.name) })),
    products: products.map<Product>((p) => ({
      id: String(p.id), offerId: str(p.offer_id), name: String(p.name), role: (p.role as ProductRole | null) ?? null, price: Number(p.price ?? 0), currency: cur(p.currency),
    })),
    sales: sales.map<Sale>((s) => ({
      id: String(s.id),
      gateway: s.gateway as Gateway,
      transactionId: String(s.transaction_id),
      approvedAt: Date.parse(String(s.approved_at)),
      refundedAt: s.refunded_at ? Date.parse(String(s.refunded_at)) : null,
      productId: String(s.product_id ?? ""),
      gross: Number(s.gross),
      net: n(s.net),
      fee: n(s.fee),
      currency: cur(s.currency),
      status: s.status === "refunded" ? "refunded" : s.status === "chargeback" ? "chargeback" : "approved",
      buyerEmail: String(s.buyer_email ?? ""),
      campaignId: str(s.campaign_id),
      adsetId: str(s.adset_id),
      adId: str(s.ad_id),
      parentSaleId: str(s.parent_sale_id),
    })),
    checkouts: checkouts.map<CheckoutEvent>((c) => ({
      t: Date.parse(String(c.occurred_at)), offerId: productOffer.get(String(c.product_id)) ?? "", gateway: c.gateway as Gateway,
    })),
    fx: Object.fromEntries(fx.map((r) => [String(r.date), Number(r.usd_brl)])),
    levas: levas.map<Leva>((l) => ({
      id: String(l.id), offerId: String(l.offer_id), code: String(l.code), name: String(l.name), createdAt: String(l.created_on), manualFinished: !!l.manual_finished,
    })),
    creatives: creatives.map<Creative>((c) => ({
      code: String(c.code), offerId: String(c.offer_id), levaId: str(c.leva_id), hook: str(c.hook), copy: str(c.copy), format: str(c.format),
      copywriter: str(c.copywriter), editor: str(c.editor), videoUrl: str(c.video_url),
    })),
    sources: {
      meta: tracked.some((a) => a.platform === "meta"),
      tiktok: tracked.some((a) => a.platform === "tiktok"),
      hotmart: !!status_?.hotmartHottok,
      cartpanda: !!status_?.cartpandaKey,
    },
  };
}
