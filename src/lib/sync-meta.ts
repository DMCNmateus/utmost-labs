import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ACCOUNT_STATUS, ACTION_TYPES, MetaError, actionValue, budget, dailySpend, hourlySpend, listAdAccounts, listStructure, type MetaDailyRow, type MetaHourlyRow } from "./meta";
import { addDays, todayIn, zonedToUtc } from "./time";

type Admin = SupabaseClient;

async function upsertChunks(db: Admin, table: string, rows: Record<string, unknown>[], onConflict: string) {
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await db.from(table).upsert(rows.slice(i, i + 500), { onConflict });
    if (error) throw new Error(`${table}: ${error.message}`);
  }
}

/** Busca as contas que o token enxerga e grava (sem mexer em "tracked"). */
export async function refreshAccounts(db: Admin) {
  const accounts = await listAdAccounts();
  const { data: existing } = await db.from("ad_accounts").select("id");
  const known = new Set((existing ?? []).map((r: { id: string }) => r.id));
  const now = new Date().toISOString();
  const rows = accounts.map((a) => ({
    id: a.id,
    platform: "meta",
    name: a.name,
    currency: a.currency,
    timezone: a.timezone_name,
    account_status: ACCOUNT_STATUS[a.account_status] ?? String(a.account_status),
    updated_at: now,
  }));
  // Num lote, coluna que falta numa linha vira null. Por isso as novas (com tracked: false)
  // vão num upsert e as conhecidas (sem tocar em tracked) em outro.
  const fresh = rows.filter((r) => !known.has(r.id)).map((r) => ({ ...r, tracked: false }));
  const old = rows.filter((r) => known.has(r.id));
  if (fresh.length) await upsertChunks(db, "ad_accounts", fresh, "id");
  if (old.length) await upsertChunks(db, "ad_accounts", old, "id");
  return accounts.length;
}

type AccountRow = { id: string; name: string; currency: string; timezone: string };

export type AccountSyncResult = {
  account: string;
  ok: boolean;
  ads: number;
  hours: number;
  spend: number;
  /** soma da quebra por hora antes do ajuste (diagnóstico) */
  hourlyRaw?: number;
  mode?: "sync" | "async";
  since: string;
  until: string;
  error?: string;
};

/**
 * Sincroniza uma conta: estrutura (campanha, conjunto, anúncio) e o gasto por hora
 * dos últimos `days` dias no fuso da conta. A janela é apagada e regravada inteira,
 * porque o Meta ainda ajusta o gasto recente.
 */
export async function syncAccount(db: Admin, acc: AccountRow, days: number): Promise<AccountSyncResult> {
  const tz = acc.timezone;
  const until = todayIn(tz);
  const since = addDays(until, -(days - 1));
  const base: AccountSyncResult = { account: acc.id, ok: false, ads: 0, hours: 0, spend: 0, since, until };
  try {
    const now = new Date().toISOString();
    const st = await listStructure(acc.id);

    const campaigns = new Map<string, Record<string, unknown>>();
    for (const c of st.campaigns)
      campaigns.set(c.id, {
        id: c.id, account_id: acc.id, name: c.name, status: c.effective_status ?? c.status ?? null, configured_status: c.status ?? null,
        objective: c.objective ?? null, daily_budget: budget(c.daily_budget), lifetime_budget: budget(c.lifetime_budget),
        created_time: c.created_time ?? null, updated_at: now,
      });
    const adsets = new Map<string, Record<string, unknown>>();
    for (const s of st.adsets)
      adsets.set(s.id, {
        id: s.id, campaign_id: s.campaign_id, account_id: acc.id, name: s.name, status: s.effective_status ?? s.status ?? null, configured_status: s.status ?? null,
        daily_budget: budget(s.daily_budget), lifetime_budget: budget(s.lifetime_budget), updated_at: now,
      });
    const ads = new Map<string, Record<string, unknown>>();
    for (const a of st.ads)
      ads.set(a.id, {
        id: a.id, adset_id: a.adset_id, campaign_id: a.campaign_id, account_id: acc.id, name: a.name,
        status: a.effective_status ?? a.status ?? null, configured_status: a.status ?? null, created_time: a.created_time ?? null, updated_at: now,
        creative_id: a.creative?.id ?? null,
        thumbnail_url: a.creative?.thumbnail_url ?? null,
        image_url: a.creative?.image_url ?? null,
        video_id: a.creative?.video_id ?? null,
        creative_title: a.creative?.title ?? null,
        creative_body: a.creative?.body ?? null,
        story_id: a.creative?.effective_object_story_id ?? null,
      });

    const preferAsync = st.ads.length > 150;
    const { rows, mode } = await hourlySpend(acc.id, since, until, { preferAsync });
    const { rows: daily } = await dailySpend(acc.id, since, until, { preferAsync });

    // anúncios apagados/arquivados não vêm na lista, mas têm gasto: cria com o nome do relatório
    for (const r of [...rows, ...daily]) {
      if (!campaigns.has(r.campaign_id))
        campaigns.set(r.campaign_id, { id: r.campaign_id, account_id: acc.id, name: r.campaign_name, status: "ARCHIVED", updated_at: now });
      if (!adsets.has(r.adset_id))
        adsets.set(r.adset_id, { id: r.adset_id, campaign_id: r.campaign_id, account_id: acc.id, name: r.adset_name, status: "ARCHIVED", updated_at: now });
      if (!ads.has(r.ad_id))
        ads.set(r.ad_id, { id: r.ad_id, adset_id: r.adset_id, campaign_id: r.campaign_id, account_id: acc.id, name: r.ad_name, status: "ARCHIVED", updated_at: now });
    }

    await upsertChunks(db, "campaigns", [...campaigns.values()], "id");
    await upsertChunks(db, "adsets", [...adsets.values()], "id");
    await upsertChunks(db, "ads", [...ads.values()], "id");

    const rec = reconcileHourly(rows, daily, acc.timezone, Date.now());
    const spendRows = rec.rows.map((r) => ({ ...r, account_id: acc.id, synced_at: now }));

    const fromUtc = new Date(zonedToUtc(since, 0, tz)).toISOString();
    const toUtc = new Date(zonedToUtc(addDays(until, 1), 0, tz)).toISOString();
    const del = await db
      .from("ad_spend_hourly")
      .delete()
      .eq("account_id", acc.id)
      .gte("hour_start", fromUtc)
      .lt("hour_start", toUtc);
    if (del.error) throw new Error(`ad_spend_hourly (apagar janela): ${del.error.message}`);
    await upsertChunks(db, "ad_spend_hourly", spendRows, "ad_id,hour_start");

    // métricas do dia por anúncio (alcance, cliques, eventos do pixel), mesma janela
    const insightRows = daily.map((r) => ({
      ad_id: r.ad_id,
      date: r.date_start,
      account_id: acc.id,
      spend: Number(r.spend ?? 0),
      impressions: r.impressions ? Number(r.impressions) : null,
      reach: r.reach ? Number(r.reach) : null,
      frequency: r.frequency ? Number(r.frequency) : null,
      link_clicks: r.inline_link_clicks ? Number(r.inline_link_clicks) : null,
      landing_page_views: actionValue(r.actions, ACTION_TYPES.landingPageView),
      initiate_checkouts: actionValue(r.actions, ACTION_TYPES.initiateCheckout),
      purchases: actionValue(r.actions, ACTION_TYPES.purchase),
      purchase_value: actionValue(r.action_values, ACTION_TYPES.purchase),
      actions: r.actions ? Object.fromEntries(r.actions.map((a) => [a.action_type, Number(a.value)])) : null,
      synced_at: now,
    }));
    const delI = await db.from("ad_insights_daily").delete().eq("account_id", acc.id).gte("date", since).lte("date", until);
    if (delI.error) throw new Error(`ad_insights_daily (apagar janela): ${delI.error.message}`);
    await upsertChunks(db, "ad_insights_daily", insightRows, "ad_id,date");

    await db.from("ad_accounts").update({ last_synced_at: now }).eq("id", acc.id);

    return {
      ...base,
      ok: true,
      mode,
      ads: ads.size,
      hours: spendRows.length,
      spend: Math.round(rec.total * 100) / 100,
      hourlyRaw: Math.round(rec.hourlyRaw * 100) / 100,
    };
  } catch (e) {
    // guarda o código do Meta junto, pra saber a causa exata (ex.: 200/190/10)
    const code = e instanceof MetaError && e.code !== undefined ? ` [código ${e.code}${e.subcode ? `/${e.subcode}` : ""}]` : "";
    return { ...base, error: (e instanceof Error ? e.message : String(e)) + code };
  }
}

export type SpendOut = { ad_id: string; hour_start: string; spend: number; impressions: number | null; clicks: number | null };

/**
 * Junta a quebra por hora com o total do dia de cada anúncio.
 * O total do dia (o mesmo do Gerenciador) manda; as horas só dizem como ele se divide.
 * - Com horas: cada hora é escalada pra soma bater com o total do dia.
 * - Sem nenhuma hora ainda (atraso do Meta): o total do dia vai pra hora atual (hoje) ou pro meio-dia (dias passados).
 */
export function reconcileHourly(hourly: MetaHourlyRow[], daily: MetaDailyRow[], tz: string, nowMs: number) {
  const key = (ad: string, d: string) => `${ad}|${d}`;
  const hours = new Map<string, { hour: number; spend: number; impressions: number | null; clicks: number | null }[]>();
  let hourlyRaw = 0;
  for (const r of hourly) {
    const hour = Number(r.hourly_stats_aggregated_by_advertiser_time_zone?.slice(0, 2));
    const spend = Number(r.spend);
    if (!Number.isFinite(hour) || !Number.isFinite(spend)) continue;
    hourlyRaw += spend;
    const k = key(r.ad_id, r.date_start);
    let list = hours.get(k);
    if (!list) hours.set(k, (list = []));
    list.push({ hour, spend, impressions: r.impressions ? Number(r.impressions) : null, clicks: r.clicks ? Number(r.clicks) : null });
  }
  const dayTotal = new Map<string, number>();
  for (const r of daily) {
    const v = Number(r.spend);
    if (Number.isFinite(v)) dayTotal.set(key(r.ad_id, r.date_start), (dayTotal.get(key(r.ad_id, r.date_start)) ?? 0) + v);
  }

  const today = todayIn(tz, nowMs);
  const nowHour = new Date(nowMs).toLocaleString("en-US", { timeZone: tz, hour: "2-digit", hourCycle: "h23" });
  const out: SpendOut[] = [];
  const push = (ad: string, date: string, hour: number, spend: number, impressions: number | null, clicks: number | null) =>
    out.push({ ad_id: ad, hour_start: new Date(zonedToUtc(date, hour, tz)).toISOString(), spend: Math.round(spend * 10000) / 10000, impressions, clicks });

  const keys = new Set([...hours.keys(), ...dayTotal.keys()]);
  for (const k of keys) {
    const [ad, date] = k.split("|");
    const list = hours.get(k) ?? [];
    const sumH = list.reduce((s, h) => s + h.spend, 0);
    const total = dayTotal.get(k);
    if (total === undefined) {
      for (const h of list) push(ad, date, h.hour, h.spend, h.impressions, h.clicks);
    } else if (sumH > 0) {
      const f = total / sumH;
      for (const h of list) push(ad, date, h.hour, h.spend * f, h.impressions, h.clicks);
    } else if (total > 0) {
      push(ad, date, date === today ? Number(nowHour) % 24 : 12, total, null, null);
    }
  }
  return { rows: out, hourlyRaw, total: out.reduce((s, r) => s + r.spend, 0) };
}

/** Sincroniza todas as contas marcadas pra acompanhar e registra em sync_runs. */
export async function runMetaSync(db: Admin, days: number) {
  const { data: run } = await db.from("sync_runs").insert({ source: "meta" }).select("id").single();
  const { data: accounts, error } = await db
    .from("ad_accounts")
    .select("id, name, currency, timezone")
    .eq("platform", "meta")
    .eq("tracked", true);
  if (error) throw new Error(error.message);

  const results: AccountSyncResult[] = [];
  for (const acc of (accounts ?? []) as AccountRow[]) results.push(await syncAccount(db, acc, days));

  const ok = results.every((r) => r.ok);
  const message = results.length
    ? results.map((r) => `${r.account}: ${r.ok ? `${r.hours} horas, ${r.spend} (por hora antes do ajuste: ${r.hourlyRaw})` : `erro: ${r.error}`}`).join(" | ")
    : "nenhuma conta marcada pra acompanhar";
  if (run) {
    await db.from("sync_runs").update({ finished_at: new Date().toISOString(), ok, message: message.slice(0, 2000) }).eq("id", run.id);
  }
  return { ok, results };
}
