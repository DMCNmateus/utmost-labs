import "server-only";
import { currencyCode, num, type Normalized, type NormalizedSale, type Tracking } from "./common";

// Cartpanda · webhooks order.created / order.paid / order.updated / order.refunded
// A documentação pública não descreve assinatura nem o corpo exato do webhook,
// então a leitura é defensiva: o evento bruto fica guardado e dá pra reprocessar
// depois de ajustar este arquivo com um evento real.

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

function pickOrder(body: Obj): Obj {
  if (isObj(body.order)) return body.order;
  if (isObj(body.data) && isObj((body.data as Obj).order)) return (body.data as Obj).order as Obj;
  if (isObj(body.data)) return body.data as Obj;
  return body;
}

export function cartpandaMeta(body: Obj) {
  const order = pickOrder(body);
  const event = String(body.event ?? body.topic ?? body.type ?? body.webhook_event ?? "order.unknown");
  const tx = order.id !== undefined ? String(order.id) : null;
  return { event, tx, key: `cartpanda:${tx ?? "sem-id"}:${event}` };
}

/** Procura UTMs e src/sck em qualquer lugar do pedido (campos, atributos e URLs). */
function findTracking(order: Obj): Tracking {
  const t: Tracking = {};
  const raw: string[] = [];
  const take = (k: string, v: unknown) => {
    if (typeof v !== "string" || !v) return;
    const key = k.toLowerCase();
    if (/^utm_(source|medium|campaign|content|term)$/.test(key)) {
      const kk = key as keyof Tracking;
      if (!t[kk]) t[kk] = v;
    } else if (key === "src" || key === "sck" || key === "xcod" || key === "ds24tr" || key === "trackingkey") raw.push(v);
  };
  const fromUrl = (u: unknown) => {
    if (typeof u !== "string" || !u.includes("=")) return;
    try {
      const url = new URL(u, "https://x.invalid");
      url.searchParams.forEach((v, k) => take(k, v));
    } catch {}
  };
  const walk = (v: unknown, depth: number) => {
    if (depth > 4 || v === null || v === undefined) return;
    if (Array.isArray(v)) {
      for (const it of v) {
        // note_attributes: [{ name: "utm_source", value: "fb" }]
        if (isObj(it) && typeof it.name === "string" && "value" in it) take(it.name, it.value);
        // tracking_parameters da Cartpanda: [{ parameter_name: "utm_source", parameter_value: "FB" }]
        if (isObj(it) && typeof it.parameter_name === "string" && "parameter_value" in it) take(it.parameter_name, it.parameter_value);
        walk(it, depth + 1);
      }
      return;
    }
    if (!isObj(v)) return;
    for (const [k, val] of Object.entries(v)) {
      if (k === "line_items" || k === "product_images_info" || k === "product_main_image" || k === "shop") continue;
      take(k, val);
      if (/(landing|referr|url|link|site)/i.test(k)) fromUrl(val);
      if (typeof val === "string" && val.startsWith("{")) {
        try {
          walk(JSON.parse(val), depth + 1);
        } catch {}
      } else walk(val, depth + 1);
    }
  };
  walk(order, 0);
  t.raw = raw.length ? raw.join(" ") : null;
  return t;
}

function sellerNet(order: Obj): number | null {
  let tx: unknown = order.transactions;
  if (typeof tx === "string") {
    try {
      tx = JSON.parse(tx);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(tx)) return null;
  let total = 0;
  let found = false;
  for (const t of tx) {
    if (!isObj(t)) continue;
    const v = num(t.seller_split_amount);
    if (v !== null) {
      total += v;
      found = true;
    }
  }
  return found ? Math.round(total * 100) / 100 : null;
}

/** Tira do evento o que não deve ser guardado: o endereço do webhook (tem a chave) e o QR do Pix. */
export function sanitizeCartpanda(body: Obj): Obj {
  const clone = structuredClone(body) as Obj;
  if (isObj(clone.webhook) && "endpoint" in clone.webhook) clone.webhook.endpoint = "[removido]";
  const order = pickOrder(clone);
  if (isObj(order.payment)) {
    for (const k of ["pix_qr", "pix_code", "card_number", "security_code", "cvv"]) if (k in order.payment) order.payment[k] = "[removido]";
  }
  for (const k of ["pix_code", "cvv", "card_token"]) if (k in order) order[k] = "[removido]";
  return clone;
}

function statusFrom(event: string, order: Obj): "approved" | "refunded" | "chargeback" | null {
  const e = event.toLowerCase();
  if (Number(order.chargeback_received) === 1) return "chargeback";
  if (e.includes("refund")) return "refunded";
  const st = String(order.status_id ?? "").toLowerCase();
  if (st === "5" || st.includes("refund")) return "refunded";
  if (e.includes("paid")) return "approved";
  if (e.includes("updated") && Number(order.payment_status) === 3) return "approved";
  return null;
}

export type CartpandaFees = {
  checkout_pct: number; // taxa de checkout da Cartpanda, cobrada fora do repasse
  card_br_pct: number;
  card_intl_pct: number;
  intl_fixed_brl: number;
  boleto_fixed_brl: number;
  pix_pct: number;
};

export const DEFAULT_CARTPANDA_FEES: CartpandaFees = {
  checkout_pct: 2.5,
  card_br_pct: 4.99,
  card_intl_pct: 9.9,
  intl_fixed_brl: 1.5,
  boleto_fixed_brl: 3.5,
  pix_pct: 0.99,
};

/**
 * Líquido do pedido:
 * - com o repasse real (seller_split_amount), desconta só a taxa de checkout, que fica fora dele;
 * - sem o repasse, calcula pela sua tabela de taxas (forma de pagamento + checkout + extra internacional).
 */
export function cartpandaNet(order: Obj, gross: number, currency: string, fees: CartpandaFees): { net: number; source: "repasse" | "tabela" } | null {
  if (gross <= 0) return null;
  const checkout = gross * (fees.checkout_pct / 100);
  const split = sellerNet(order);
  if (split !== null) return { net: round2(split - checkout), source: "repasse" };

  const method = String(order.payment_type ?? (isObj(order.payment) ? order.payment.type : "") ?? "").toLowerCase();
  const intl = currency !== "BRL";
  let methodFee: number | null = null;
  if (method.includes("pix")) methodFee = gross * (fees.pix_pct / 100);
  else if (method.includes("boleto")) methodFee = fees.boleto_fixed_brl;
  else if (method.includes("cc") || method.includes("card") || method.includes("credit")) methodFee = gross * ((intl ? fees.card_intl_pct : fees.card_br_pct) / 100);
  if (methodFee === null) return null; // forma de pagamento desconhecida: sem dados
  // o extra internacional é em reais; se o pedido não é em reais, não arrisca converter aqui
  const extra = intl ? null : 0;
  if (extra === null) return null;
  return { net: round2(gross - methodFee - checkout - extra), source: "tabela" };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function normalizeCartpanda(body: Obj, receivedAt: string, fees: CartpandaFees = DEFAULT_CARTPANDA_FEES): Normalized[] {
  const order = pickOrder(body);
  const { event } = cartpandaMeta(body);
  const orderId = order.id !== undefined ? String(order.id) : null;
  if (!orderId) return [{ kind: "ignore", reason: "sem id do pedido" }];

  const customer = isObj(order.customer) ? order.customer : {};
  const email = String(order.email ?? customer.email ?? "").toLowerCase() || null;
  const currency = currencyCode(order.currency) ?? currencyCode(order.presentment_currency) ?? "BRL";
  const items = (Array.isArray(order.line_items) ? order.line_items : []).filter(isObj);

  if (event.toLowerCase().includes("created")) {
    const first = items[0];
    return [
      {
        kind: "checkout",
        at: receivedAt,
        product: first
          ? { externalId: String(first.product_id ?? first.variant_id ?? first.id), name: String(first.title ?? first.name ?? "Produto"), price: num(first.price), currency }
          : null,
        buyerEmail: email,
      },
    ];
  }

  const status = statusFrom(event, order);
  if (!status) return [{ kind: "ignore", reason: `${event} sem pagamento confirmado` }];

  const tracking = findTracking(order);
  // líquido: o repasse ao vendedor (transactions[].seller_split_amount), quando a Cartpanda manda.
  // Sem esse campo, o líquido fica sem dados (nunca inventado).
  const orderGrossForNet = items.length
    ? items.reduce((sum, it) => sum + Math.max(0, (num(it.price) ?? 0) * (num(it.quantity) ?? 1) - (num(it.total_discount) ?? 0)), 0)
    : num(order.total_price) ?? 0;
  const orderNet = cartpandaNet(order, orderGrossForNet, currency, fees)?.net ?? null;
  const orderGross = items.length
    ? items.reduce((sum, it) => sum + Math.max(0, (num(it.price) ?? 0) * (num(it.quantity) ?? 1) - (num(it.total_discount) ?? 0)), 0)
    : num(order.total_price) ?? 0;
  const sales: NormalizedSale[] = [];

  if (!items.length) {
    const total = num(order.total_price) ?? (typeof order.unformatted_total_price === "number" ? order.unformatted_total_price / 100 : null);
    if (total === null) return [{ kind: "ignore", reason: "pedido sem itens e sem total" }];
    sales.push(base(orderId, orderId, false, { externalId: `pedido`, name: "Pedido Cartpanda", price: total, currency }, total));
  } else {
    // um item = uma venda; o primeiro é o principal, os outros (bump/upsell) ficam ligados a ele
    const mainTx = `${orderId}:${String(items[0].id ?? 0)}`;
    items.forEach((it, i) => {
      const qty = num(it.quantity) ?? 1;
      const unit = num(it.price) ?? 0;
      const discount = num(it.total_discount) ?? 0;
      const gross = Math.max(0, Math.round((unit * qty - discount) * 100) / 100);
      const tx = `${orderId}:${String(it.id ?? i)}`;
      sales.push(
        base(
          tx,
          i === 0 ? tx : mainTx,
          i > 0 && !Number(it.is_ocu) && !Number(it.up_sell_id),
          { externalId: String(it.product_id ?? it.variant_id ?? it.id), name: String(it.title ?? it.name ?? "Produto"), price: unit, currency },
          gross,
        ),
      );
    });
  }
  return sales;

  function base(tx: string, parentRef: string, isBump: boolean, product: NormalizedSale["product"], gross: number): NormalizedSale {
    return {
      kind: "sale",
      status: status!,
      transactionId: tx,
      parentRef,
      isBump,
      product,
      // o horário do pedido vem sem fuso; o webhook chega na hora, então usamos o recebimento
      approvedAt: receivedAt,
      eventAt: receivedAt,
      gross,
      // o líquido do pedido é dividido entre os itens na proporção do valor de cada um
      net: orderNet !== null && orderGross > 0 ? Math.round(((orderNet * gross) / orderGross) * 100) / 100 : null,
      fee: orderNet !== null && orderGross > 0 ? Math.round((gross - (orderNet * gross) / orderGross) * 100) / 100 : null,
      currency,
      buyerEmail: email,
      paymentMethod: typeof order.payment_type === "string" ? order.payment_type : null,
      tracking,
    };
  }
}
