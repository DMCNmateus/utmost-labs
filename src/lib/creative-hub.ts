import type { Creative, Dataset, Leva, Rule, Rules, Settings } from "./types";
import { entityMetrics, finalizeRow, indexOf, type EntityRow, type Filters } from "./metrics";
import { addDays, diffDays, localize, todayIn } from "./time";

// Padrão de nome do anúncio: OFERTA.L08.G2.C1.F1.CP-JO.ED-MA
// (oferta, leva, gancho, copy, formato, copywriter, editor). As duas últimas partes são opcionais.
const NAME_RE =
  /^([A-Z0-9]+)(?:[.\s_-]+L(\d{1,3}))?[.\s_-]+G(\d{1,3})[.\s_-]+C(\d{1,3})[.\s_-]+F(\d{1,3})(?:[.\s_-]+CP-([A-Z0-9]+))?(?:[.\s_-]+ED-([A-Z0-9]+))?/i;

export type ParsedName = {
  offer: string;
  leva: string | null;
  hook: string;
  copy: string;
  format: string;
  copywriter: string | null;
  editor: string | null;
  code: string;
};

export function parseAdName(name: string): ParsedName | null {
  const m = name.trim().toUpperCase().match(NAME_RE);
  if (!m) return null;
  const pad = (s: string) => s.padStart(2, "0");
  const leva = m[2] ? "L" + pad(m[2]) : null;
  const code = `${m[1]}${leva ? "." + leva : ""}.G${m[3]}.C${m[4]}.F${m[5]}`;
  return {
    offer: m[1],
    leva,
    hook: "G" + m[3],
    copy: "C" + m[4],
    format: "F" + m[5],
    copywriter: m[6] ?? null,
    editor: m[7] ?? null,
    code,
  };
}

export type CreativeStatus = "campeao" | "validado" | "em_teste" | "reprovado" | "nao_testado";

export const STATUS_LABEL: Record<CreativeStatus, string> = {
  campeao: "Campeão",
  validado: "Validado",
  em_teste: "Em teste",
  reprovado: "Reprovado",
  nao_testado: "Sem gasto",
};

export type CreativeRow = Creative &
  EntityRow & {
    status: CreativeStatus;
    tested: boolean;
    firstSpend: string | null;
    accounts: string[];
    adIds: string[];
  };

export type LevaStatus = "nao_testada" | "em_teste" | "finalizada";

export const LEVA_STATUS_LABEL: Record<LevaStatus, string> = {
  nao_testada: "não testada",
  em_teste: "em teste",
  finalizada: "finalizada",
};

export type LevaRow = Leva & {
  isWildcard: boolean;
  offerName: string;
  creatives: CreativeRow[];
  total: number;
  tested: number;
  validated: number; // validados + campeões
  champions: number;
  spend: number;
  revenue: number;
  profit: number;
  roas: number | null;
  sales: number;
  accounts: number;
  status: LevaStatus;
  rateValidated: number | null;
  rateChampion: number | null;
};

export function meetsRule(r: EntityRow, rule: Rule): boolean {
  if (!rule.salesOn && !rule.metricOn) return false;
  if (rule.salesOn && r.mainSales < rule.minSales) return false;
  if (rule.metricOn) {
    const v = rule.metric === "roas" ? r.roas : r.roi;
    if (v === null || v < rule.minValue) return false;
  }
  return true;
}

export function ruleSentence(kind: "validado" | "campeão", rule: Rule): string {
  const parts: string[] = [];
  if (rule.salesOn) parts.push(`${rule.minSales} ${rule.minSales === 1 ? "venda" : "vendas"} ou mais`);
  if (rule.metricOn)
    parts.push(`${rule.metric.toUpperCase()} ${rule.minValue.toFixed(2).replace(".", ",")}x ou mais`);
  if (!parts.length) return `Nenhuma condição ligada: nenhum criativo será ${kind}.`;
  const tail = parts.length === 2 ? " Os dois critérios precisam ser atendidos." : "";
  return `Um criativo será ${kind} com ${parts.join(" e ")}.${tail}`;
}

export function ruleShort(rule: Rule): string {
  const parts: string[] = [];
  if (rule.salesOn) parts.push(`${rule.minSales} vendas+`);
  if (rule.metricOn) parts.push(`${rule.metric.toUpperCase()} ${rule.minValue.toFixed(2).replace(".", ",")}x+`);
  return parts.length ? parts.join(" e ") : "sem condição";
}

const WILDCARD = "__sem_leva__";

/** Junta os anúncios por criativo (o mesmo criativo em várias contas conta uma vez só). */
export function buildCreativeHub(
  ds: Dataset,
  settings: Settings,
  rules: Rules,
  opts: { accountId: string | "all"; platform: "meta" | "tiktok" },
  finishedLevas: string[] = [],
) {
  const idx = indexOf(ds);
  const today = todayIn(settings.timezone);
  const filters: Filters = {
    period: { start: "2000-01-01", end: today, prevStart: "2000-01-01", prevEnd: "2000-01-01", days: 1, prevMaxHour: null },
    accountId: opts.accountId,
    offerId: "all",
    platform: opts.platform,
  };
  const em = entityMetrics(ds, filters, settings);

  // primeiro dia com gasto de cada anúncio
  const firstSpend = new Map<string, string>();
  for (const r of ds.spend) {
    const d = localize(r.t, settings.timezone).date;
    const cur = firstSpend.get(r.adId);
    if (!cur || d < cur) firstSpend.set(r.adId, d);
  }

  const creativeByCode = new Map(ds.creatives.map((c) => [c.code, c]));
  const levaByKey = new Map(ds.levas.map((l) => [`${l.offerId}|${l.code}`, l]));
  const offerByCode = new Map(ds.offers.map((o) => [o.code, o]));
  const rows = new Map<string, CreativeRow>();

  for (const ad of ds.ads) {
    const acc = idx.adToAccount.get(ad.id) ?? "";
    if (opts.accountId !== "all" && acc !== opts.accountId) continue;
    const parsed = parseAdName(ad.name);
    if (!parsed) continue;
    const offer = offerByCode.get(parsed.offer);
    if (!offer) continue;
    const leva = parsed.leva ? levaByKey.get(`${offer.id}|${parsed.leva}`) : undefined;
    let row = rows.get(parsed.code);
    if (!row) {
      const base: Creative = creativeByCode.get(parsed.code) ?? {
        code: parsed.code,
        offerId: offer.id,
        levaId: leva?.id ?? null,
        hook: parsed.hook,
        copy: parsed.copy,
        format: parsed.format,
        copywriter: parsed.copywriter,
        editor: parsed.editor,
        videoUrl: null,
      };
      row = {
        ...base,
        levaId: base.levaId ?? leva?.id ?? null,
        copywriter: base.copywriter ?? parsed.copywriter,
        editor: base.editor ?? parsed.editor,
        spend: 0, mainSales: 0, allSales: 0, revenue: 0, net: 0, profit: 0,
        roas: null, roi: null, cpa: null,
        status: "nao_testado", tested: false, firstSpend: null, accounts: [], adIds: [],
      };
      rows.set(parsed.code, row);
    }
    row.adIds.push(ad.id);
    if (!row.accounts.includes(acc)) row.accounts.push(acc);
    const m = em.ad.get(ad.id);
    if (m) {
      row.spend += m.spend;
      row.mainSales += m.mainSales;
      row.allSales += m.allSales;
      row.revenue += m.revenue;
      row.net += m.net;
    }
    const fs = firstSpend.get(ad.id);
    if (fs && (!row.firstSpend || fs < row.firstSpend)) row.firstSpend = fs;
  }

  // criativos cadastrados na tela que ainda não viraram anúncio
  for (const c of ds.creatives) {
    if (rows.has(c.code)) continue;
    rows.set(c.code, {
      ...c,
      spend: 0, mainSales: 0, allSales: 0, revenue: 0, net: 0, profit: 0,
      roas: null, roi: null, cpa: null,
      status: "nao_testado", tested: false, firstSpend: null, accounts: [], adIds: [],
    });
  }

  for (const r of rows.values()) {
    finalizeRow(r, settings);
    r.tested = r.spend > 0 && r.spend >= rules.minSpend;
    if (!r.tested) r.status = "nao_testado";
    else if (meetsRule(r, rules.champion)) r.status = "campeao";
    else if (meetsRule(r, rules.validated)) r.status = "validado";
    else if (r.firstSpend && diffDays(r.firstSpend, today) >= rules.testDays) r.status = "reprovado";
    else r.status = "em_teste";
  }

  const creatives = [...rows.values()];
  const offerName = new Map(ds.offers.map((o) => [o.id, o.name]));

  const levaRows: LevaRow[] = [];
  const groups = new Map<string, CreativeRow[]>();
  for (const c of creatives) {
    const key = c.levaId ?? `${WILDCARD}|${c.offerId}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = []));
    g.push(c);
  }
  const allLevas: (Leva & { isWildcard: boolean })[] = ds.levas.map((l) => ({ ...l, isWildcard: false }));
  for (const key of groups.keys()) {
    if (key.startsWith(WILDCARD)) {
      const offerId = key.split("|")[1];
      allLevas.push({
        id: key, offerId, code: "—", name: "Sem leva", createdAt: "", manualFinished: false, isWildcard: true,
      });
    }
  }

  for (const l of allLevas) {
    levaRows.push(levaStats(l, groups.get(l.id) ?? [], offerName.get(l.offerId) ?? "", rules, today, finishedLevas));
  }

  levaRows.sort((a, b) => {
    if (a.isWildcard !== b.isWildcard) return a.isWildcard ? 1 : -1;
    return a.createdAt.localeCompare(b.createdAt) || a.code.localeCompare(b.code);
  });

  return { creatives, levas: levaRows };
}

export type HubData = ReturnType<typeof buildCreativeHub>;

/** Números de uma leva a partir dos criativos dela (usado também depois dos filtros). */
export function levaStats(
  l: Leva & { isWildcard: boolean },
  cs: CreativeRow[],
  offerName: string,
  rules: Rules,
  today: string,
  finishedLevas: string[] = [],
): LevaRow {
  const tested = cs.filter((c) => c.tested);
  const validated = tested.filter((c) => c.status === "validado" || c.status === "campeao").length;
  const champions = tested.filter((c) => c.status === "campeao").length;
  const spend = cs.reduce((s, c) => s + c.spend, 0);
  const revenue = cs.reduce((s, c) => s + c.revenue, 0);
  const profit = cs.reduce((s, c) => s + c.profit, 0);
  const sales = cs.reduce((s, c) => s + c.mainSales, 0);
  const accounts = new Set(cs.flatMap((c) => c.accounts)).size;

  let status: LevaStatus = "em_teste";
  if (spend <= 0) status = "nao_testada";
  else if (l.manualFinished || finishedLevas.includes(l.id)) status = "finalizada";
  else if (cs.length > 0 && cs.every((c) => c.firstSpend && addDays(c.firstSpend, rules.testDays) <= today))
    status = "finalizada";

  return {
    ...l,
    offerName,
    creatives: cs,
    total: cs.length,
    tested: tested.length,
    validated,
    champions,
    spend,
    revenue,
    profit,
    roas: spend > 0 ? revenue / spend : null,
    sales,
    accounts,
    status,
    rateValidated: tested.length ? validated / tested.length : null,
    rateChampion: tested.length ? champions / tested.length : null,
  };
}
