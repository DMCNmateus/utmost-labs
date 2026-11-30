import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

// Caminho comum de todo webhook de venda:
// 1) guarda o evento bruto (com o conteúdo completo, pra poder reprocessar)
// 2) não conta o mesmo evento duas vezes (gateway + transação + tipo do evento)
// 3) grava/atualiza a venda, liga bump/upsell à venda principal e herda a origem.

export type Gateway = "hotmart" | "cartpanda";

export type Tracking = {
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  utm_content?: string | null;
  utm_term?: string | null;
  raw?: string | null; // src/sck/xcod como chegou
};

export type NormalizedSale = {
  kind: "sale";
  status: "approved" | "refunded" | "chargeback";
  transactionId: string;
  /** Transação/pedido da venda principal (pra bump e upsell). Igual ao próprio id na principal. */
  parentRef: string | null;
  isBump: boolean;
  product: { externalId: string; name: string; price: number | null; currency: string | null };
  approvedAt: string; // ISO
  eventAt: string; // ISO (quando o reembolso/chargeback aconteceu)
  gross: number;
  net: number | null;
  fee: number | null;
  currency: string;
  buyerEmail: string | null;
  paymentMethod: string | null;
  tracking: Tracking;
};

export type NormalizedCheckout = {
  kind: "checkout";
  at: string;
  product: { externalId: string; name: string; price: number | null; currency: string | null } | null;
  buyerEmail: string | null;
};

export type Normalized =
  | NormalizedSale
  | NormalizedCheckout
  | { kind: "ignore"; reason: string };

type Db = SupabaseClient;

/** Guarda o evento bruto. Devolve o id e se ele já tinha sido processado antes. */
export async function storeRawEvent(
  db: Db,
  e: { gateway: Gateway; eventType: string; transactionId: string | null; dedupeKey: string; payload: unknown; headers: Record<string, string> },
): Promise<{ id: number; alreadyProcessed: boolean }> {
  const { data, error } = await db
    .from("webhook_events")
    .insert({
      gateway: e.gateway,
      event_type: e.eventType,
      transaction_id: e.transactionId,
      dedupe_key: e.dedupeKey,
      payload: e.payload,
      headers: e.headers,
      signature_ok: true,
    })
    .select("id")
    .single();
  if (!error && data) return { id: data.id, alreadyProcessed: false };

  // 23505 = já existe esse evento (reenvio do gateway)
  if (error?.code === "23505") {
    const { data: ex } = await db.from("webhook_events").select("id, processed_at").eq("dedupe_key", e.dedupeKey).single();
    if (ex) return { id: ex.id, alreadyProcessed: !!ex.processed_at };
  }
  throw new Error(`webhook_events: ${error?.message}`);
}

export async function markProcessed(db: Db, id: number, err: string | null) {
  await db
    .from("webhook_events")
    .update({ processed_at: err ? null : new Date().toISOString(), error: err })
    .eq("id", id);
}

/** Cabeçalhos úteis pra auditoria, sem nenhum segredo. */
export function safeHeaders(req: Request): Record<string, string> {
  const keep = ["content-type", "user-agent", "x-forwarded-for", "x-hotmart-event", "x-request-id"];
  const out: Record<string, string> = {};
  for (const k of keep) {
    const v = req.headers.get(k);
    if (v) out[k] = v.slice(0, 300);
  }
  return out;
}

// ---------- origem (rastreio) ----------

// Formato compacto que o script de rastreio manda no sck/src/xcod quando os UTMs
// não voltam no webhook: "fb-<campanha>-<conjunto>-<anúncio>" ou só "fb-<anúncio>".
const COMPACT_FULL = /^(fb|ig|meta|tt|tiktok)[-_.|:](\d{5,})[-_.|:](\d{5,})[-_.|:](\d{5,})$/i;
const COMPACT_AD = /^(fb|ig|meta|tt|tiktok)[-_.|:](\d{5,})$/i;

export type Attribution = {
  campaignId: string | null;
  adsetId: string | null;
  adId: string | null;
  source: string | null;
};

export function parseTracking(t: Tracking): Attribution {
  const empty: Attribution = { campaignId: null, adsetId: null, adId: null, source: null };
  // aceita só o ID ("1202…") ou "Nome|ID" (ex.: "AD 08|1202…"), formato comum de parâmetro de URL
  const digits = (v?: string | null) => {
    if (!v) return null;
    const x = decodeURIComponentSafe(v).trim();
    if (/^\d{5,}$/.test(x)) return x;
    const m = x.match(/\|\s*(\d{5,})\s*$/);
    return m ? m[1] : null;
  };

  // 1) UTMs com os IDs (padrão dos parâmetros de URL do painel)
  const ad = digits(t.utm_content);
  if (ad) {
    return { campaignId: digits(t.utm_campaign), adsetId: digits(t.utm_medium), adId: ad, source: t.utm_source ?? null };
  }
  // 2) formato compacto no sck/src/xcod
  for (const part of (t.raw ?? "").split(/[\s,;]+/)) {
    const v = decodeURIComponentSafe(part);
    let m = v.match(COMPACT_FULL);
    if (m) return { source: m[1].toLowerCase(), campaignId: m[2], adsetId: m[3], adId: m[4] };
    m = v.match(COMPACT_AD);
    if (m) return { ...empty, source: m[1].toLowerCase(), adId: m[2] };
  }
  return empty;
}

function decodeURIComponentSafe(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

// ---------- gravação ----------

async function upsertProduct(db: Db, gateway: Gateway, p: NormalizedSale["product"], roleHint: string | null) {
  const { data: ex } = await db
    .from("products")
    .select("id, role")
    .eq("gateway", gateway)
    .eq("external_id", p.externalId)
    .maybeSingle();
  if (ex) {
    if (!ex.role && roleHint) await db.from("products").update({ role: roleHint }).eq("id", ex.id);
    return ex.id as string;
  }
  const { data, error } = await db
    .from("products")
    .insert({ gateway, external_id: p.externalId, name: p.name, price: p.price, currency: p.currency, role: roleHint })
    .select("id")
    .single();
  if (error?.code === "23505") {
    const { data: again } = await db.from("products").select("id").eq("gateway", gateway).eq("external_id", p.externalId).single();
    return again!.id as string;
  }
  if (error) throw new Error(`products: ${error.message}`);
  return data.id as string;
}

export async function processSale(db: Db, gateway: Gateway, s: NormalizedSale, eventId: number) {
  const productId = await upsertProduct(db, gateway, s.product, s.isBump ? "bump" : null);

  const { data: existing } = await db
    .from("sales")
    .select("id, status, approved_at, ad_id, parent_sale_id")
    .eq("gateway", gateway)
    .eq("transaction_id", s.transactionId)
    .maybeSingle();

  // reembolso/chargeback de uma venda já gravada: só muda o status
  if (existing && s.status !== "approved") {
    const { error } = await db
      .from("sales")
      .update({ status: s.status, refunded_at: s.eventAt, updated_at: new Date().toISOString() })
      .eq("id", existing.id);
    if (error) throw new Error(`sales (reembolso): ${error.message}`);
    return { saleId: existing.id as string, action: s.status };
  }
  // aprovação repetida (ex.: PURCHASE_COMPLETE depois do APPROVED): só completa a origem se faltava
  if (existing && s.status === "approved") {
    if (!existing.ad_id) {
      let a = parseTracking(s.tracking);
      if (a.adId && (!a.campaignId || !a.adsetId)) {
        const { data: ad } = await db.from("ads").select("campaign_id, adset_id").eq("id", a.adId).maybeSingle();
        if (ad) a = { ...a, campaignId: a.campaignId ?? ad.campaign_id, adsetId: a.adsetId ?? ad.adset_id };
      }
      if (a.adId) {
        await db
          .from("sales")
          .update({
            campaign_id: a.campaignId,
            adset_id: a.adsetId,
            ad_id: a.adId,
            attribution: "utm",
            utm_source: s.tracking.utm_source ?? a.source,
            utm_medium: s.tracking.utm_medium ?? null,
            utm_campaign: s.tracking.utm_campaign ?? null,
            utm_content: s.tracking.utm_content ?? null,
            utm_term: s.tracking.utm_term ?? null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existing.id);
        // bumps/upsells desse pedido que ficaram sem origem herdam a mesma
        await db
          .from("sales")
          .update({ campaign_id: a.campaignId, adset_id: a.adsetId, ad_id: a.adId, attribution: "parent" })
          .eq("parent_sale_id", existing.id)
          .is("ad_id", null);
        return { saleId: existing.id as string, action: "origem completada" };
      }
    }
    return { saleId: existing.id as string, action: "duplicate" };
  }

  // origem: UTM/sck → venda principal → mesmo e-mail nas 24h anteriores
  let attr = parseTracking(s.tracking);
  let attribution: "utm" | "parent" | "email_24h" | null = attr.adId ? "utm" : null;
  // veio só o id do anúncio (sck da Hotmart tem limite de 30 caracteres): completa pelo próprio anúncio
  if (attr.adId && (!attr.campaignId || !attr.adsetId)) {
    const { data: ad } = await db.from("ads").select("campaign_id, adset_id").eq("id", attr.adId).maybeSingle();
    if (ad) attr = { ...attr, campaignId: attr.campaignId ?? ad.campaign_id, adsetId: attr.adsetId ?? ad.adset_id };
  }

  let parentSaleId: string | null = null;
  // o id vai num filtro do PostgREST: só letras, números, _ - e :
  if (s.parentRef && s.parentRef !== s.transactionId && /^[\w:-]{1,80}$/.test(s.parentRef)) {
    const { data: parent } = await db
      .from("sales")
      .select("id, campaign_id, adset_id, ad_id, utm_source")
      .eq("gateway", gateway)
      .or(`transaction_id.eq.${s.parentRef},order_id.eq.${s.parentRef}`)
      .is("parent_sale_id", null)
      .limit(1)
      .maybeSingle();
    if (parent) {
      parentSaleId = parent.id;
      if (!attr.adId && parent.ad_id) {
        attr = { campaignId: parent.campaign_id, adsetId: parent.adset_id, adId: parent.ad_id, source: parent.utm_source };
        attribution = "parent";
      }
    }
  }
  if (!parentSaleId && s.buyerEmail) {
    const since = new Date(new Date(s.approvedAt).getTime() - 24 * 3_600_000).toISOString();
    const { data: prev } = await db
      .from("sales")
      .select("id, campaign_id, adset_id, ad_id, utm_source, product_id, products(role)")
      .eq("buyer_email", s.buyerEmail)
      .is("parent_sale_id", null)
      .gte("approved_at", since)
      .lt("approved_at", s.approvedAt)
      .order("approved_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    // só vira filho se for de outro produto (recompra do mesmo produto é venda nova)
    if (prev && prev.product_id !== productId) {
      parentSaleId = prev.id;
      if (!attr.adId && prev.ad_id) {
        attr = { campaignId: prev.campaign_id, adsetId: prev.adset_id, adId: prev.ad_id, source: prev.utm_source };
        attribution = "email_24h";
      }
    }
  }

  const row = {
    gateway,
    transaction_id: s.transactionId,
    order_id: s.parentRef ?? s.transactionId,
    parent_sale_id: parentSaleId,
    product_id: productId,
    status: s.status,
    approved_at: s.approvedAt,
    refunded_at: s.status === "approved" ? null : s.eventAt,
    gross: s.gross,
    net: s.net,
    fee: s.fee,
    currency: s.currency,
    buyer_email: s.buyerEmail,
    payment_method: s.paymentMethod,
    utm_source: s.tracking.utm_source ?? attr.source,
    utm_medium: s.tracking.utm_medium ?? null,
    utm_campaign: s.tracking.utm_campaign ?? null,
    utm_content: s.tracking.utm_content ?? null,
    utm_term: s.tracking.utm_term ?? null,
    tracking_raw: s.tracking.raw ?? null,
    campaign_id: attr.campaignId,
    adset_id: attr.adsetId,
    ad_id: attr.adId,
    attribution,
    first_event_id: eventId,
  };
  const { data: ins, error } = await db.from("sales").insert(row).select("id").single();
  if (error?.code === "23505") return { saleId: null, action: "duplicate" };
  if (error) throw new Error(`sales: ${error.message}`);

  // filhos que chegaram antes da principal: liga agora e passa a origem
  const { data: orphans } = await db
    .from("sales")
    .select("id, ad_id")
    .eq("gateway", gateway)
    .eq("order_id", s.transactionId)
    .neq("id", ins.id)
    .is("parent_sale_id", null);
  for (const o of orphans ?? []) {
    await db
      .from("sales")
      .update({
        parent_sale_id: ins.id,
        ...(o.ad_id ? {} : { campaign_id: attr.campaignId, adset_id: attr.adsetId, ad_id: attr.adId, attribution: attr.adId ? "parent" : null }),
      })
      .eq("id", o.id);
  }
  return { saleId: ins.id as string, action: "created" };
}

export async function processCheckout(db: Db, gateway: Gateway, c: NormalizedCheckout, eventId: number) {
  const productId = c.product ? await upsertProduct(db, gateway, { ...c.product }, null) : null;
  const { error } = await db.from("checkout_events").insert({
    gateway,
    occurred_at: c.at,
    product_id: productId,
    buyer_email: c.buyerEmail,
    webhook_event_id: eventId,
  });
  if (error) throw new Error(`checkout_events: ${error.message}`);
  return { action: "checkout" };
}

export async function processNormalized(db: Db, gateway: Gateway, n: Normalized, eventId: number) {
  if (n.kind === "sale") return processSale(db, gateway, n, eventId);
  if (n.kind === "checkout") return processCheckout(db, gateway, n, eventId);
  return { action: `ignorado: ${n.reason}` };
}

export function num(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string" || !v.trim()) return null;
  const s = v.trim().replace(/[^\d.,-]/g, "");
  // "1.000,00" (BR) ou "1,000.00" (US) ou "1000.00"
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  let norm = s;
  if (lastComma > lastDot) norm = s.replace(/\./g, "").replace(",", ".");
  else norm = s.replace(/,/g, "");
  const n = Number(norm);
  return Number.isFinite(n) ? n : null;
}

export function currencyCode(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim()) return null;
  const s = v.trim().toUpperCase();
  if (s === "R$" || s === "BRL") return "BRL";
  if (s === "$" || s === "US$" || s === "USD") return "USD";
  if (s === "€" || s === "EUR") return "EUR";
  return /^[A-Z]{3}$/.test(s) ? s : null;
}
