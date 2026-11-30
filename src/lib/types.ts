// Formato dos dados que o painel usa. Os dados de exemplo e, depois, os dados reais
// do Supabase chegam nesse mesmo formato, então as telas não mudam.

export type Platform = "meta" | "tiktok";
export type Currency = "BRL" | "USD";
export type Gateway = "hotmart" | "cartpanda";
export type EntityStatus = "ACTIVE" | "PAUSED";

export type AdAccount = {
  id: string;
  name: string;
  platform: Platform;
  currency: Currency;
  timezone: string;
};

export type Campaign = {
  id: string;
  accountId: string;
  name: string;
  /** liga/desliga escolhido no Meta (o interruptor) */
  status: EntityStatus;
  /** situação real de entrega no Meta (effective_status), ex.: CAMPAIGN_PAUSED, IN_PROCESS */
  delivery?: string | null;
  dailyBudget: number | null; // na moeda da conta
};

export type AdSet = {
  id: string;
  campaignId: string;
  name: string;
  /** liga/desliga escolhido no Meta (o interruptor) */
  status: EntityStatus;
  /** situação real de entrega no Meta (effective_status), ex.: CAMPAIGN_PAUSED, IN_PROCESS */
  delivery?: string | null;
  dailyBudget: number | null;
};

export type Ad = {
  id: string;
  adsetId: string;
  name: string;
  /** liga/desliga escolhido no Meta (o interruptor) */
  status: EntityStatus;
  /** situação real de entrega no Meta (effective_status), ex.: CAMPAIGN_PAUSED, IN_PROCESS */
  delivery?: string | null;
  /** criativo (miniatura, texto) — vazio quando o Meta não mandou */
  thumbnailUrl?: string | null;
  imageUrl?: string | null;
  videoId?: string | null;
  creativeTitle?: string | null;
  creativeBody?: string | null;
};

/** Gasto de um anúncio numa hora (t = início da hora, em ms UTC), na moeda da conta. */
export type SpendRow = { adId: string; t: number; spend: number };

export type ProductRole = "main" | "bump" | "upsell1" | "upsell2" | "downsell";

export type Offer = { id: string; code: string; name: string };

export type Product = {
  id: string;
  offerId: string | null;
  name: string;
  role: ProductRole | null;
  price: number;
  currency: Currency;
};

export type SaleStatus = "approved" | "refunded" | "chargeback";

export type Sale = {
  id: string;
  gateway: Gateway;
  transactionId: string;
  approvedAt: number; // ms UTC
  refundedAt: number | null; // reembolso ou chargeback
  productId: string;
  gross: number;
  net: number | null; // null = o gateway não mandou (aparece como "sem dados")
  fee: number | null;
  currency: Currency;
  status: SaleStatus;
  buyerEmail: string;
  campaignId: string | null;
  adsetId: string | null;
  adId: string | null;
  parentSaleId: string | null; // upsell/bump ligado à venda principal
};

/** Checkout iniciado (só quando o gateway manda esse evento). */
export type CheckoutEvent = { t: number; offerId: string; gateway: Gateway };

export type Leva = {
  id: string;
  offerId: string;
  code: string; // ex.: L08
  name: string;
  createdAt: string; // AAAA-MM-DD
  manualFinished: boolean;
};

export type Creative = {
  code: string; // ex.: ATLAS.L08.G2.C1.F1
  offerId: string;
  levaId: string | null;
  hook: string | null;
  copy: string | null;
  format: string | null;
  copywriter: string | null;
  editor: string | null;
  videoUrl: string | null;
};

/** Métricas do Meta por anúncio e por dia (dia no fuso da conta de anúncio). */
export type InsightRow = {
  adId: string;
  date: string;
  spend: number;
  impressions: number | null;
  reach: number | null;
  linkClicks: number | null;
  landingPageViews: number | null;
  initiateCheckouts: number | null;
  purchases: number | null;
  purchaseValue: number | null;
  actions: Record<string, number> | null;
};

export type Dataset = {
  isSample: boolean;
  lastSyncAt: number | null;
  /** Última rodada do Meta falhou? Desde quando e por quê (null = tudo certo ou sem informação). */
  syncProblem?: { since: number; message: string } | null;
  accounts: AdAccount[];
  campaigns: Campaign[];
  adsets: AdSet[];
  ads: Ad[];
  spend: SpendRow[];
  /** Métricas do Meta por anúncio e dia (alcance, cliques, eventos do pixel). Vazio = sem dados. */
  insights: InsightRow[];
  offers: Offer[];
  products: Product[];
  sales: Sale[];
  checkouts: CheckoutEvent[];
  /** Cotação USD→BRL por dia (AAAA-MM-DD), fonte PTAX do Banco Central. */
  fx: Record<string, number>;
  levas: Leva[];
  creatives: Creative[];
  /** Quais fontes estão conectadas. Fonte desligada = "sem dados", nunca zero. */
  sources: { meta: boolean; tiktok: boolean; hotmart: boolean; cartpanda: boolean };
};

export type Settings = {
  timezone: string;
  currency: Currency;
  adTaxPct: number; // imposto sobre o gasto de anúncio (PIS/COFINS)
  revenueTaxPct: number; // imposto sobre o faturamento
  costPerSale: number; // custo fixo por venda do produto principal, em BRL
};

export type RuleMetric = "roas" | "roi";

export type Rule = {
  salesOn: boolean;
  minSales: number;
  metricOn: boolean;
  metric: RuleMetric;
  minValue: number;
};

export type Rules = {
  validated: Rule;
  champion: Rule;
  minSpend: number; // gasto mínimo pra contar como testado (BRL)
  testDays: number; // dias de teste pra uma leva ser finalizada
};
