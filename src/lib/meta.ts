import "server-only";

// Cliente mínimo da Marketing API do Meta (só leitura, permissão ads_read).
// O token vem de META_ACCESS_TOKEN (usuário do sistema, não vence) e vai no
// cabeçalho Authorization, nunca na URL, pra não aparecer em log.

export const META_API_VERSION = process.env.META_API_VERSION || "v27.0";
const BASE = `https://graph.facebook.com/${META_API_VERSION}`;

export class MetaError extends Error {
  code?: number;
  subcode?: number;
  constructor(message: string, code?: number, subcode?: number) {
    super(message);
    this.code = code;
    this.subcode = subcode;
  }
}

function token() {
  const t = process.env.META_ACCESS_TOKEN;
  if (!t) throw new MetaError("META_ACCESS_TOKEN não configurado na Vercel");
  return t;
}

export function hasMetaToken() {
  return !!process.env.META_ACCESS_TOKEN;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Erros de limite de chamadas: espera e tenta de novo.
const RATE_CODES = new Set([4, 17, 32, 613, 80000, 80001, 80002, 80003, 80004, 80005, 80006, 80008, 80009, 80014]);

/** Lê o uso informado pelo Meta e, se estiver alto, segura um pouco antes da próxima chamada. */
async function respectUsage(res: Response) {
  const raw = res.headers.get("x-business-use-case-usage") || res.headers.get("x-ad-account-usage");
  if (!raw) return;
  try {
    const data = JSON.parse(raw) as Record<string, { call_count?: number; total_time?: number; total_cputime?: number }[]> & {
      acc_id_util_pct?: number;
    };
    let max = typeof data.acc_id_util_pct === "number" ? data.acc_id_util_pct : 0;
    for (const v of Object.values(data)) {
      if (!Array.isArray(v)) continue;
      for (const u of v) max = Math.max(max, u.call_count ?? 0, u.total_time ?? 0, u.total_cputime ?? 0);
    }
    if (max >= 90) await sleep(15_000);
    else if (max >= 75) await sleep(3_000);
  } catch {
    // cabeçalho em formato inesperado: segue
  }
}

type Params = Record<string, string | number | undefined>;

async function call(method: "GET" | "POST", urlOrPath: string, params: Params = {}, attempt = 0): Promise<unknown> {
  const url = new URL(urlOrPath.startsWith("http") ? urlOrPath : BASE + urlOrPath);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, String(v));
  url.searchParams.delete("access_token");
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token()}` },
    cache: "no-store",
  });
  await respectUsage(res);
  const body = (await res.json().catch(() => ({}))) as { error?: { message: string; code?: number; error_subcode?: number } };
  if (body.error) {
    const { code, error_subcode, message } = body.error;
    if (code !== undefined && RATE_CODES.has(code) && attempt < 3) {
      await sleep(20_000 * (attempt + 1));
      return call(method, urlOrPath, params, attempt + 1);
    }
    if (res.status >= 500 && attempt < 2) {
      await sleep(3_000);
      return call(method, urlOrPath, params, attempt + 1);
    }
    throw new MetaError(message, code, error_subcode);
  }
  return body;
}

export async function metaGet<T>(path: string, params: Params = {}): Promise<T> {
  return (await call("GET", path, params)) as T;
}

/** Busca todas as páginas de uma lista. */
export async function metaAll<T>(path: string, params: Params = {}, max = 50_000): Promise<T[]> {
  const out: T[] = [];
  let page = (await call("GET", path, { limit: 500, ...params })) as { data?: T[]; paging?: { next?: string } };
  for (;;) {
    out.push(...(page.data ?? []));
    if (!page.paging?.next || out.length >= max) break;
    page = (await call("GET", page.paging.next)) as typeof page;
  }
  return out;
}

// ---------- contas ----------

export type MetaAccount = {
  id: string;
  name: string;
  currency: string;
  timezone_name: string;
  account_status: number;
};

export async function listAdAccounts(): Promise<MetaAccount[]> {
  return metaAll<MetaAccount>("/me/adaccounts", { fields: "id,name,currency,timezone_name,account_status" });
}

export const ACCOUNT_STATUS: Record<number, string> = {
  1: "ativa",
  2: "desativada",
  3: "pagamento pendente",
  7: "em análise de risco",
  8: "acerto pendente",
  9: "em período de carência",
  100: "fechamento pendente",
  101: "fechada",
};

// ---------- estrutura ----------

export type MetaCampaign = {
  id: string;
  name: string;
  status?: string;
  effective_status?: string;
  objective?: string;
  daily_budget?: string;
  lifetime_budget?: string;
  created_time?: string;
};
export type MetaAdSet = MetaCampaign & { campaign_id: string };
export type MetaCreative = {
  id?: string;
  thumbnail_url?: string;
  image_url?: string;
  video_id?: string;
  title?: string;
  body?: string;
  effective_object_story_id?: string;
};
export type MetaAd = {
  id: string;
  name: string;
  adset_id: string;
  campaign_id: string;
  status?: string;
  effective_status?: string;
  created_time?: string;
  creative?: MetaCreative;
};

export async function listStructure(accountId: string) {
  const [campaigns, adsets, ads] = await Promise.all([
    metaAll<MetaCampaign>(`/${accountId}/campaigns`, {
      fields: "id,name,status,effective_status,objective,daily_budget,lifetime_budget,created_time",
    }),
    metaAll<MetaAdSet>(`/${accountId}/adsets`, {
      fields: "id,name,campaign_id,status,effective_status,daily_budget,lifetime_budget",
    }),
    metaAll<MetaAd>(`/${accountId}/ads`, {
      fields:
        "id,name,adset_id,campaign_id,status,effective_status,created_time," +
        "creative{id,thumbnail_url,image_url,video_id,title,body,effective_object_story_id}",
      thumbnail_width: 320,
      thumbnail_height: 320,
    }),
  ]);
  return { campaigns, adsets, ads };
}

// ---------- gasto por hora ----------

export type MetaHourlyRow = {
  ad_id: string;
  ad_name: string;
  adset_id: string;
  adset_name: string;
  campaign_id: string;
  campaign_name: string;
  spend: string;
  impressions?: string;
  clicks?: string;
  date_start: string; // dia no fuso da conta
  hourly_stats_aggregated_by_advertiser_time_zone: string; // "13:00:00 - 13:59:59"
};

const INSIGHT_PARAMS = (since: string, until: string) => ({
  level: "ad",
  fields: "ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,spend,impressions,clicks",
  breakdowns: "hourly_stats_aggregated_by_advertiser_time_zone",
  time_range: JSON.stringify({ since, until }),
  time_increment: 1,
});

/** Relatório assíncrono: o Meta monta em segundo plano e a gente busca quando ficar pronto. */
async function insightsAsync<T>(accountId: string, params: Params): Promise<T[]> {
  const job = (await call("POST", `/${accountId}/insights`, params)) as { report_run_id: string };
  const started = Date.now();
  for (;;) {
    await sleep(Date.now() - started < 20_000 ? 2_000 : 5_000);
    const st = await metaGet<{ async_status: string; async_percent_completion: number }>(`/${job.report_run_id}`, {
      fields: "async_status,async_percent_completion",
    });
    if (st.async_status === "Job Completed") break;
    if (st.async_status === "Job Failed" || st.async_status === "Job Skipped") {
      throw new MetaError(`Relatório assíncrono do Meta falhou (${st.async_status})`);
    }
    if (Date.now() - started > 120_000) throw new MetaError("Relatório assíncrono do Meta demorou demais");
  }
  return metaAll<T>(`/${job.report_run_id}/insights`);
}

async function insights<T>(accountId: string, params: Params, preferAsync: boolean): Promise<{ rows: T[]; mode: "sync" | "async" }> {
  if (preferAsync) return { rows: await insightsAsync<T>(accountId, params), mode: "async" };
  try {
    return { rows: await metaAll<T>(`/${accountId}/insights`, params), mode: "sync" };
  } catch (e) {
    // "Please reduce the amount of data" e parecidos: cai pro relatório assíncrono
    if (e instanceof MetaError && (e.code === 1 || e.code === 2 || e.code === 100)) {
      return { rows: await insightsAsync<T>(accountId, params), mode: "async" };
    }
    throw e;
  }
}

export function hourlySpend(accountId: string, since: string, until: string, opts: { preferAsync: boolean }) {
  return insights<MetaHourlyRow>(accountId, INSIGHT_PARAMS(since, until), opts.preferAsync);
}

export type MetaAction = { action_type: string; value: string };
export type MetaDailyRow = Omit<MetaHourlyRow, "hourly_stats_aggregated_by_advertiser_time_zone"> & {
  reach?: string;
  frequency?: string;
  inline_link_clicks?: string;
  actions?: MetaAction[];
  action_values?: MetaAction[];
};

/**
 * Total do dia por anúncio, sem quebra por hora: é o mesmo número do Gerenciador de Anúncios.
 * A quebra por hora chega atrasada nas horas recentes; o total do dia serve pra corrigir.
 */
export function dailySpend(accountId: string, since: string, until: string, opts: { preferAsync: boolean }) {
  return insights<MetaDailyRow>(
    accountId,
    {
      level: "ad",
      fields:
        "ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,spend,impressions,clicks,reach,frequency,inline_link_clicks,actions,action_values",
      time_range: JSON.stringify({ since, until }),
      time_increment: 1,
    },
    opts.preferAsync,
  );
}

/** Orçamento vem em centavos da moeda da conta. */
export function budget(v?: string): number | null {
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n / 100 : null;
}

/** Pega o valor de um evento do pixel, na ordem de preferência dos nomes. */
export function actionValue(list: MetaAction[] | undefined, types: string[]): number | null {
  if (!list?.length) return null;
  for (const t of types) {
    const a = list.find((x) => x.action_type === t);
    if (a) return Number(a.value);
  }
  return null;
}

export const ACTION_TYPES = {
  landingPageView: ["landing_page_view", "omni_landing_page_view"],
  initiateCheckout: ["offsite_conversion.fb_pixel_initiate_checkout", "initiate_checkout", "omni_initiated_checkout"],
  purchase: ["offsite_conversion.fb_pixel_purchase", "purchase", "omni_purchase"],
};

/**
 * Alcance e frequência de um período inteiro (não dá pra somar o alcance de dias),
 * direto do Meta, no nível pedido.
 */
export async function periodReach(accountId: string, level: "campaign" | "adset" | "ad", since: string, until: string) {
  const idField = `${level}_id`;
  const rows = await metaAll<Record<string, string>>(`/${accountId}/insights`, {
    level,
    fields: `${idField},reach,frequency,impressions`,
    time_range: JSON.stringify({ since, until }),
  });
  return rows.map((r) => ({ id: r[idField], reach: Number(r.reach ?? 0), frequency: Number(r.frequency ?? 0), impressions: Number(r.impressions ?? 0) }));
}

export const PREVIEW_FORMATS = ["MOBILE_FEED_STANDARD", "INSTAGRAM_STANDARD", "INSTAGRAM_STORY", "INSTAGRAM_REELS"] as const;
export type PreviewFormat = (typeof PREVIEW_FORMATS)[number];

/** Pré-visualização oficial do anúncio: devolve só o endereço do iframe do Meta. */
export async function adPreview(adId: string, format: PreviewFormat): Promise<string | null> {
  const r = await metaGet<{ data?: { body?: string }[] }>(`/${adId}/previews`, { ad_format: format });
  const body = r.data?.[0]?.body ?? "";
  const m = body.match(/src="([^"]+)"/);
  if (!m) return null;
  const src = m[1].replace(/&amp;/g, "&");
  try {
    const u = new URL(src);
    // só aceita quadro do próprio Meta
    if (u.protocol !== "https:" || !/(^|\.)facebook\.com$/.test(u.hostname)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

// ---------- escrita (Etapa 8): só ligar e pausar ----------
// Usa um token separado, META_WRITE_TOKEN (ads_management). O de leitura continua só lendo.

export function hasMetaWriteToken() {
  return !!process.env.META_WRITE_TOKEN;
}

async function writeCall(method: "GET" | "POST", path: string, params: Params) {
  const t = process.env.META_WRITE_TOKEN;
  if (!t) throw new MetaError("META_WRITE_TOKEN não configurado na Vercel");
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, String(v));
  let res: Response;
  try {
    // nunca espera mais de 15 s por uma resposta do Meta
    res = await fetch(url, { method, headers: { Authorization: `Bearer ${t}` }, cache: "no-store", signal: AbortSignal.timeout(15_000) });
  } catch (e) {
    const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    throw new MetaError(timeout ? "o Meta não respondeu em 15 segundos" : `falha de rede com o Meta: ${e instanceof Error ? e.message : e}`);
  }
  const body = (await res.json().catch(() => ({}))) as { error?: { message: string; code?: number; error_subcode?: number } } & Record<string, unknown>;
  if (body.error) throw new MetaError(body.error.message, body.error.code, body.error.error_subcode);
  return body;
}

/** Liga ou pausa uma campanha, conjunto ou anúncio e devolve o status que o Meta confirma depois. */
export async function setObjectStatus(objectId: string, status: "ACTIVE" | "PAUSED") {
  const t0 = Date.now();
  console.log(`[meta-status] ${objectId} → ${status}: enviando`);
  await writeCall("POST", `/${objectId}`, { status });
  console.log(`[meta-status] ${objectId}: Meta aceitou em ${Date.now() - t0} ms, conferindo`);
  const after = (await writeCall("GET", `/${objectId}`, { fields: "status,effective_status" })) as { status?: string; effective_status?: string };
  console.log(`[meta-status] ${objectId}: agora ${after.status}/${after.effective_status} (${Date.now() - t0} ms)`);
  return { after: after.status ?? null, effectiveAfter: after.effective_status ?? null };
}
