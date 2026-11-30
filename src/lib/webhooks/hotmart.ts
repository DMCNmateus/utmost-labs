import "server-only";
import { currencyCode, num, type Normalized } from "./common";

// Hotmart · Webhook 2.0.0 (eventos de pedido e abandono de carrinho)
// https://developers.hotmart.com/docs/pt-BR/2.0.0/webhook/purchase-webhook/

type HotmartPayload = {
  id?: string;
  creation_date?: number;
  event?: string;
  version?: string;
  data?: {
    product?: { id?: number; ucode?: string; name?: string };
    buyer?: { email?: string };
    commissions?: { value?: number; currency_value?: string; source?: string; currency_conversion?: { converted_value?: number; converted_to_currency?: string } }[];
    purchase?: {
      approved_date?: number;
      order_date?: number | string;
      full_price?: { value?: number; currency_value?: string };
      price?: { value?: number; currency_value?: string };
      offer?: { code?: string };
      origin?: { src?: string; sck?: string; xcod?: string };
      order_bump?: { is_order_bump?: boolean; parent_purchase_transaction?: string };
      status?: string;
      transaction?: string;
      payment?: { type?: string };
    };
    // abandono de carrinho
    checkout_country?: unknown;
  };
};

/** Moedas que o painel sabe converter (cotação USD→BRL). */
const PANEL_CURRENCIES = new Set(["BRL", "USD"]);

const SALE_EVENTS: Record<string, "approved" | "refunded" | "chargeback"> = {
  PURCHASE_APPROVED: "approved",
  PURCHASE_COMPLETE: "approved",
  PURCHASE_REFUNDED: "refunded",
  PURCHASE_CHARGEBACK: "chargeback",
};

export function hotmartMeta(body: HotmartPayload) {
  const event = body.event ?? "UNKNOWN";
  const tx = body.data?.purchase?.transaction ?? null;
  // abandono de carrinho não tem transação: usa o id do evento
  const key = `hotmart:${tx ?? body.id ?? "sem-id"}:${event}`;
  return { event, tx, key };
}

export function normalizeHotmart(body: HotmartPayload): Normalized {
  const event = body.event ?? "";
  const d = body.data ?? {};
  const p = d.purchase ?? {};
  const eventAt = new Date(body.creation_date ?? Date.now()).toISOString();

  if (event === "PURCHASE_OUT_OF_SHOPPING_CART") {
    return {
      kind: "checkout",
      at: eventAt,
      product: d.product?.id ? { externalId: String(d.product.id), name: d.product.name ?? `Produto ${d.product.id}`, price: null, currency: null } : null,
      buyerEmail: d.buyer?.email?.toLowerCase() ?? null,
    };
  }

  const status = SALE_EVENTS[event];
  if (!status) {
    // boleto/Pix gerado, cancelado, expirado, atrasado, disputa: não é venda (ainda)
    return { kind: "ignore", reason: event || "evento sem nome" };
  }
  // o evento de teste da Hotmart vem com product.id = 0: aí usa o ucode
  const productKey = d.product?.id ? String(d.product.id) : d.product?.ucode ?? null;
  if (!p.transaction || !productKey) return { kind: "ignore", reason: "sem transação ou produto" };

  let currency = currencyCode(p.price?.currency_value) ?? currencyCode(p.full_price?.currency_value) ?? "BRL";
  let gross = num(p.price?.value) ?? num(p.full_price?.value);
  if (gross === null) return { kind: "ignore", reason: "sem valor" };

  // líquido = comissão do produtor, na moeda da venda
  let net: number | null = null;
  const commissions = d.commissions ?? [];
  const prod = commissions.find((c) => c.source === "PRODUCER");
  if (prod) {
    if (currencyCode(prod.currency_value) === currency) net = num(prod.value);
    else if (currencyCode(prod.currency_conversion?.converted_to_currency) === currency) net = num(prod.currency_conversion?.converted_value);
  }

  // Comprador pagando em moeda local (COP, EUR, MXN...): o painel só converte BRL e USD.
  // Aí a venda passa pra moeda das comissões (a do produtor, em geral USD):
  // bruto = soma de todas as comissões nessa moeda, líquido = a do produtor.
  const prodCur = prod ? currencyCode(prod.currency_value) : null;
  if (!PANEL_CURRENCIES.has(currency) && prod && prodCur && PANEL_CURRENCIES.has(prodCur)) {
    const same = commissions.filter((c) => currencyCode(c.currency_value) === prodCur).map((c) => num(c.value));
    if (same.every((v) => v !== null)) {
      currency = prodCur;
      gross = Math.round(same.reduce((a, v) => a + (v as number), 0) * 100) / 100;
      net = num(prod.value);
    }
  }
  const fee = net !== null ? Math.round((gross - net) * 100) / 100 : null;

  const bump = p.order_bump?.is_order_bump === true;
  const parentTx = bump && p.order_bump?.parent_purchase_transaction ? p.order_bump.parent_purchase_transaction : null;

  const origin = p.origin ?? {};
  const raw = [origin.sck, origin.src, origin.xcod].filter(Boolean).join(" ") || null;

  return {
    kind: "sale",
    status,
    transactionId: p.transaction,
    parentRef: parentTx ?? p.transaction,
    isBump: bump && !!parentTx,
    product: { externalId: productKey, name: d.product?.name ?? `Produto ${productKey}`, price: gross, currency },
    approvedAt: new Date(p.approved_date ?? body.creation_date ?? Date.now()).toISOString(),
    eventAt,
    gross,
    net,
    fee,
    currency,
    buyerEmail: d.buyer?.email?.toLowerCase() ?? null,
    paymentMethod: p.payment?.type ?? null,
    tracking: { raw },
  };
}
