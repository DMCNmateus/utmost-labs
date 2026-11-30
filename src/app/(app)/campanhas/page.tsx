"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Columns3, FolderOpen, GripVertical, LayoutGrid, Plus, RectangleVertical, Search, Trash2, X } from "lucide-react";
import { useAppState } from "@/components/app-state";
import { FiltersBar, SyncLine } from "@/components/filters";
import { Card, Loading, PageTitle, Pill, SampleBanner, Td, Th, cx } from "@/components/ui";
import { int, money, pct, ratio } from "@/lib/format";
import { entityMetrics, finalizeRow, type EntityRow } from "@/lib/metrics";
import {
  BASE_METRICS, DEFAULT_COLUMNS, addMetaAgg, customDef, emptyMetaAgg, metaMetrics, type CustomMetric, type MetricCtx, type MetricDef, type MetricFormat,
} from "@/lib/meta-metrics";
import type { Ad, Currency, EntityStatus } from "@/lib/types";
import { CreativeModal, CreativeThumb } from "@/components/creative-preview";
import { ConfirmToggle, StatusSwitch, type ToggleTarget } from "@/components/status-toggle";
import { createClient } from "@/lib/supabase/client";
import { dateTimeIn } from "@/lib/format";

type Reach = Record<"campaign" | "adset" | "ad", Record<string, { reach: number; frequency: number }>>;

const COLS_KEY = "campaign-columns";

function fmt(v: number | null, f: MetricFormat, cur: Currency) {
  if (v === null || !Number.isFinite(v)) return "—";
  if (f === "money") return money(v, cur);
  if (f === "int") return int(v);
  if (f === "pct") return pct(v, 1);
  return ratio(v);
}

export default function CampanhasPage() {
  const { ds, filters, settings, customMetrics, setCustomMetrics, reload } = useAppState();
  const [statusTarget, setToggleTarget] = useState<ToggleTarget | null>(null);
  const [canWrite, setCanWrite] = useState<boolean | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [history, setHistory] = useState<{ id: number; created_at: string; object_name: string | null; action: string; ok: boolean; error: string | null }[]>([]);

  const loadHistory = async () => {
    const { data } = await createClient().from("meta_actions").select("id,created_at,object_name,action,ok,error").order("created_at", { ascending: false }).limit(10);
    setHistory((data as typeof history) ?? []);
  };
  useEffect(() => {
    if (!ds || ds.isSample) return;
    fetch("/api/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setCanWrite(!!j?.metaWriteToken))
      .catch(() => setCanWrite(false));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ds?.isSample]);
  const [tab, setTab] = useState<Level>("campaign");
  const [selC, setSelC] = useState<Set<string>>(new Set());
  const [selS, setSelS] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [sortKey, setSortKey] = useState("spend");
  const [onlyActive, setOnlyActive] = useState(false);
  const [cols, setCols] = useState<string[]>(DEFAULT_COLUMNS);
  const [picker, setPicker] = useState(false);
  const [builder, setBuilder] = useState(false);
  const [reach, setReach] = useState<Reach | null>(null);
  const [reachState, setReachState] = useState<"idle" | "loading" | "error">("idle");
  const [preview, setPreview] = useState<Ad | null>(null);
  const cur = settings.currency;

  // colunas escolhidas ficam salvas neste navegador
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(COLS_KEY) ?? "null");
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (Array.isArray(saved) && saved.length) setCols(saved);
    } catch {}
  }, []);
  const saveCols = (c: string[]) => {
    setCols(c);
    try {
      localStorage.setItem(COLS_KEY, JSON.stringify(c));
    } catch {}
  };

  // alcance e frequência do período, direto do Meta (não dá pra somar dias)
  const needsReach = cols.includes("reach") || cols.includes("frequency");
  useEffect(() => {
    if (!ds || ds.isSample || !needsReach) return;
    let alive = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReachState("loading");
    fetch(`/api/meta/reach?since=${filters.period.start}&until=${filters.period.end}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => alive && (setReach(j), setReachState("idle")))
      .catch(() => alive && setReachState("error"));
    return () => {
      alive = false;
    };
  }, [ds, filters.period.start, filters.period.end, needsReach]);

  const defs = useMemo<MetricDef[]>(() => [...BASE_METRICS, ...customMetrics.map(customDef)], [customMetrics]);
  const shown = cols.map((k) => defs.find((d) => d.key === k)).filter((d): d is MetricDef => !!d);

  const em = useMemo(() => (ds ? entityMetrics(ds, filters, settings) : null), [ds, filters, settings]);
  const mm = useMemo(() => (ds ? metaMetrics(ds, filters) : null), [ds, filters]);
  const sortDef = defs.find((d) => d.key === sortKey) ?? defs[0];

  const ctx = (level: Level, id: string): MetricCtx => ({
    e: em?.[level].get(id),
    m: mm?.[level].get(id),
    reach: reach?.[level]?.[id],
  });

  // Campanhas que passam nos filtros de cima (plataforma, conta, oferta). As abas partem daqui.
  const base = useMemo(() => {
    if (!ds) return null;
    const accounts = new Map(ds.accounts.map((a) => [a.id, a]));
    const offerCode = ds.offers.find((o) => o.id === filters.offerId)?.code;
    const campaigns = ds.campaigns
      .filter((c) => accounts.get(c.accountId)?.platform === filters.platform)
      .filter((c) => filters.accountId === "all" || c.accountId === filters.accountId)
      .filter((c) => filters.offerId === "all" || (offerCode && c.name.toUpperCase().startsWith(offerCode)));
    const cIds = new Set(campaigns.map((c) => c.id));
    const adsets = ds.adsets.filter((a) => cIds.has(a.campaignId));
    const sIds = new Set(adsets.map((a) => a.id));
    const ads = ds.ads.filter((a) => sIds.has(a.adsetId));
    return { accounts, campaigns, adsets, ads, cName: new Map(campaigns.map((c) => [c.id, c.name])), sById: new Map(adsets.map((a) => [a.id, a])) };
  }, [ds, filters.platform, filters.accountId, filters.offerId]);

  // seleção só vale pro que ainda aparece com os filtros atuais
  const selCampaigns = useMemo(() => new Set(base?.campaigns.filter((c) => selC.has(c.id)).map((c) => c.id) ?? []), [base, selC]);
  const selAdsets = useMemo(
    () => new Set(base?.adsets.filter((a) => selS.has(a.id) && (!selCampaigns.size || selCampaigns.has(a.campaignId))).map((a) => a.id) ?? []),
    [base, selS, selCampaigns],
  );

  const rows = useMemo<ListRow[]>(() => {
    if (!base || !em) return [];
    const s = q.trim().toLowerCase();
    const keep = (name: string, status: EntityStatus) => (!onlyActive || status === "ACTIVE") && (!s || name.toLowerCase().includes(s));
    let list: ListRow[];
    if (tab === "campaign") {
      list = base.campaigns.filter((c) => keep(c.name, c.status)).map((c) => {
        const sets = base.adsets.filter((a) => a.campaignId === c.id);
        const ids = new Set(sets.map((a) => a.id));
        return { level: "campaign", id: c.id, name: c.name, sub: base.accounts.get(c.accountId)?.name, status: c.status, delivery: c.delivery, budget: c.dailyBudget, childAds: base.ads.filter((a) => ids.has(a.adsetId)).length };
      });
    } else if (tab === "adset") {
      list = base.adsets
        .filter((a) => !selCampaigns.size || selCampaigns.has(a.campaignId))
        .filter((a) => keep(a.name, a.status))
        .map((a) => ({ level: "adset", id: a.id, name: a.name, sub: base.cName.get(a.campaignId), status: a.status, delivery: a.delivery, budget: a.dailyBudget, childAds: base.ads.filter((ad) => ad.adsetId === a.id).length }));
    } else {
      list = base.ads
        .filter((ad) => (selAdsets.size ? selAdsets.has(ad.adsetId) : !selCampaigns.size || selCampaigns.has(base.sById.get(ad.adsetId)?.campaignId ?? "")))
        .filter((ad) => keep(ad.name, ad.status))
        .map((ad) => ({ level: "ad", id: ad.id, name: ad.name, sub: base.sById.get(ad.adsetId)?.name, status: ad.status, delivery: ad.delivery, budget: null, childAds: 1, ad }));
    }
    return list.sort((a, b) => (sortDef.get(ctx(a.level, b.id)) ?? -Infinity) - (sortDef.get(ctx(a.level, a.id)) ?? -Infinity));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, em, mm, reach, tab, q, sortKey, onlyActive, defs, selCampaigns, selAdsets]);

  // Totais das linhas visíveis: soma o que é somável e recalcula as taxas a partir das somas
  // (CPA = gasto total ÷ vendas totais, não soma de CPAs). Alcance não soma: fica em branco.
  const totalCtx = useMemo<MetricCtx | null>(() => {
    if (!rows.length || !em || !mm) return null;
    const e: EntityRow = { spend: 0, mainSales: 0, allSales: 0, revenue: 0, net: 0, profit: 0, roas: null, roi: null, cpa: null };
    const m = emptyMetaAgg();
    let anyE = false;
    let anyM = false;
    for (const r of rows) {
      const re = em[r.level].get(r.id);
      if (re) {
        anyE = true;
        e.spend += re.spend;
        e.mainSales += re.mainSales;
        e.allSales += re.allSales;
        e.revenue += re.revenue;
        e.net += re.net;
      }
      const rm = mm[r.level].get(r.id);
      if (rm) {
        anyM = true;
        addMetaAgg(m, rm);
      }
    }
    return { e: anyE ? finalizeRow(e, settings) : undefined, m: anyM ? m : undefined, reach: undefined };
  }, [rows, em, mm, settings]);

  const sel = tab === "campaign" ? selCampaigns : tab === "adset" ? selAdsets : null;
  const setSel = (next: Set<string>) => {
    if (tab === "campaign") {
      setSelC(next);
      setSelS(new Set()); // conjuntos marcados podiam ser de outra campanha
    } else if (tab === "adset") setSelS(next);
  };
  const flip = (id: string) => {
    if (!sel) return;
    const next = new Set(sel);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSel(next);
  };
  const allChecked = !!sel && rows.length > 0 && rows.every((r) => sel.has(r.id));
  // clicar no nome: abre só aquele item no nível de baixo, como no Gerenciador
  const drill = (r: ListRow) => {
    if (r.level === "campaign") {
      setSelC(new Set([r.id]));
      setSelS(new Set());
      setTab("adset");
    } else if (r.level === "adset") {
      setSelS(new Set([r.id]));
      setTab("ad");
    } else if (r.ad) setPreview(r.ad);
  };
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const adsetsLabel = selCampaigns.size ? `Conjuntos de ${plural(selCampaigns.size, "campanha", "campanhas")}` : "Conjuntos";
  const adsLabel = selAdsets.size
    ? `Anúncios de ${plural(selAdsets.size, "conjunto", "conjuntos")}`
    : selCampaigns.size
      ? `Anúncios de ${plural(selCampaigns.size, "campanha", "campanhas")}`
      : "Anúncios";
  const tzDiffers = ds?.accounts.some((a) => a.timezone !== settings.timezone);
  const actionTypes = useMemo(() => {
    const set = new Set<string>();
    for (const r of ds?.insights ?? []) for (const k of Object.keys(r.actions ?? {})) set.add(k);
    return [...set].sort();
  }, [ds]);

  return (
    <>
      <PageTitle title="Campanhas" subtitle="Campanha, conjunto e anúncio com gasto, métricas do Meta, eventos do pixel e vendas na mesma linha." />
      {ds?.isSample && <SampleBanner />}
      <FiltersBar />
      <SyncLine />
      {!ds || !em || !mm ? (
        <Loading />
      ) : (
        <Card className="overflow-hidden">
          <div className="flex overflow-x-auto border-b border-line" role="tablist">
            <TabButton active={tab === "campaign"} onClick={() => setTab("campaign")} icon={<FolderOpen size={15} />} label="Campanhas" count={selCampaigns.size} onClear={() => (setSelC(new Set()), setSelS(new Set()))} />
            <TabButton active={tab === "adset"} onClick={() => setTab("adset")} icon={<LayoutGrid size={15} />} label={adsetsLabel} count={selAdsets.size} onClear={() => setSelS(new Set())} />
            <TabButton active={tab === "ad"} onClick={() => setTab("ad")} icon={<RectangleVertical size={15} />} label={adsLabel} />
          </div>
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
            <div className="relative">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={tab === "campaign" ? "Buscar campanha" : tab === "adset" ? "Buscar conjunto" : "Buscar anúncio"}
                className="h-9 w-72 max-w-full rounded-lg border border-line bg-card pl-8 pr-3 text-sm outline-none focus:border-accent"
              />
            </div>
            <label className="flex items-center gap-2 text-sm text-muted">
              <input type="checkbox" checked={onlyActive} onChange={(e) => setOnlyActive(e.target.checked)} />
              Só ativos
            </label>
            <div className="relative ml-auto flex items-center gap-2">
              <label className="flex items-center gap-2 text-sm text-muted">
                Ordenar por
                <select value={sortKey} onChange={(e) => setSortKey(e.target.value)} className="h-8 rounded-lg border border-line bg-card px-2 text-sm text-fg">
                  {shown.map((d) => (
                    <option key={d.key} value={d.key}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" onClick={() => setPicker((v) => !v)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-sm hover:bg-subtle">
                <Columns3 size={14} /> Colunas
              </button>
              <button type="button" onClick={() => setBuilder(true)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-sm hover:bg-subtle">
                <Plus size={14} /> Criar métrica
              </button>
              {picker && <ColumnPicker defs={defs} cols={cols} onChange={saveCols} onClose={() => setPicker(false)} />}
            </div>
            <p className="w-full text-xs text-muted">
              Ligar e pausar pede confirmação e fica no histórico; orçamento é só leitura. Cliques, visualizações e finalizações vêm do Meta (eventos do pixel atribuídos ao anúncio); vendas e
              faturamento vêm do gateway.
              {tzDiffers && " As métricas do Meta são recortadas no dia do fuso da conta de anúncio."}
              {needsReach && reachState === "loading" && " Buscando alcance no Meta…"}
              {needsReach && reachState === "error" && <span className="text-danger"> Não consegui buscar o alcance no Meta agora.</span>}
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px]">
              <thead className="border-b border-line bg-subtle">
                <tr>
                  <Th className="w-10">
                    {sel && (
                      <input
                        type="checkbox"
                        aria-label="Marcar todos"
                        checked={allChecked}
                        onChange={() => setSel(allChecked ? new Set() : new Set(rows.map((r) => r.id)))}
                        className="h-4 w-4"
                      />
                    )}
                  </Th>
                  <Th>Status</Th>
                  <Th>{tab === "campaign" ? "Campanha" : tab === "adset" ? "Conjunto" : "Anúncio"}</Th>
                  <Th right>Orçamento/dia</Th>
                  {shown.map((d) => (
                    <Th key={d.key} right>
                      <button
                        type="button"
                        draggable
                        title="Clique pra ordenar · arraste pra mudar a posição"
                        onDragStart={(e) => {
                          e.dataTransfer.setData("text/col", d.key);
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          const from = cols.indexOf(e.dataTransfer.getData("text/col"));
                          const to = cols.indexOf(d.key);
                          if (from >= 0 && to >= 0 && from !== to) saveCols(move(cols, from, to));
                        }}
                        onClick={() => setSortKey(d.key)}
                        className={cx("cursor-grab uppercase active:cursor-grabbing", sortKey === d.key && "text-accent")}
                      >
                        {d.label}
                      </button>
                    </Th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={4 + shown.length} className="px-4 py-10 text-center text-sm text-muted">
                      {tab === "campaign" ? "Nenhuma campanha com esses filtros." : tab === "adset" ? "Nenhum conjunto com esses filtros." : "Nenhum anúncio com esses filtros."}
                    </td>
                  </tr>
                )}
                {rows.map((r) => (
                  <Row
                    key={r.id}
                    row={r}
                    checked={sel?.has(r.id)}
                    onCheck={sel ? () => flip(r.id) : undefined}
                    onOpen={() => drill(r)}
                    ctx={ctx(r.level, r.id)}
                    shown={shown}
                    cur={cur}
                    onPreview={setPreview}
                    canWrite={canWrite}
                    onStatus={() => setToggleTarget({ level: r.level, id: r.id, name: r.name, status: r.status, dailyBudget: r.budget, childAds: r.childAds, spendInPeriod: em?.[r.level].get(r.id)?.spend ?? null })}
                  />
                ))}
              </tbody>
              {totalCtx && (
                <tfoot className="border-t-2 border-line bg-subtle font-semibold">
                  <tr>
                    <Td />
                    <Td />
                    <Td className="text-fg">
                      Total · {rows.length} {tab === "campaign" ? (rows.length === 1 ? "campanha" : "campanhas") : tab === "adset" ? (rows.length === 1 ? "conjunto" : "conjuntos") : rows.length === 1 ? "anúncio" : "anúncios"}
                    </Td>
                    <Td right className="text-muted">—</Td>
                    {shown.map((d) => {
                      const v = d.get(totalCtx);
                      const tone = d.key === "profit" && v !== null ? (v >= 0 ? "text-success" : "text-danger") : v === null ? "text-muted" : "text-fg";
                      return (
                        <Td key={d.key} right className={tone}>
                          {fmt(v, d.format, cur)}
                        </Td>
                      );
                    })}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </Card>
      )}
      {statusTarget && (
        <ConfirmToggle
          target={statusTarget}
          cur={cur}
          onClose={() => setToggleTarget(null)}
          onDone={async (m) => {
            setToggleTarget(null);
            setActionMsg(m);
            await reload();
            loadHistory();
          }}
        />
      )}
      {!ds?.isSample && (
        <Card className="mt-4">
          <div className="flex items-center justify-between px-5 pt-4">
            <h2 className="text-sm font-semibold text-fg">Histórico de ações no Meta</h2>
            {canWrite === false && <span className="text-xs text-muted">Ligar e pausar fica disponível quando META_WRITE_TOKEN estiver na Vercel.</span>}
          </div>
          {actionMsg && <p className="px-5 pt-2 text-sm text-success">{actionMsg}</p>}
          <div className="px-5 pb-4 pt-2">
            {history.length === 0 ? (
              <p className="text-sm text-muted">Nenhuma ação feita pelo painel ainda.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {history.map((h) => (
                  <li key={h.id} className="flex flex-wrap gap-x-3">
                    <span className="text-muted">{dateTimeIn(new Date(h.created_at).getTime(), settings.timezone)}</span>
                    <span className="text-fg">{h.action === "PAUSED" ? "Pausou" : "Ativou"} {h.object_name}</span>
                    {h.ok ? <span className="text-success">confirmado</span> : <span className="text-danger">falhou{h.error ? `: ${h.error}` : ""}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      )}
      {preview && <CreativeModal ad={preview} sample={ds?.isSample} onClose={() => setPreview(null)} />}
      {builder && (
        <MetricBuilder
          defs={BASE_METRICS}
          actionTypes={actionTypes}
          existing={customMetrics}
          onSave={(m) => {
            setCustomMetrics([...customMetrics, m]);
            saveCols([...cols, `custom:${m.id}`]);
            setBuilder(false);
          }}
          onDelete={(id) => {
            setCustomMetrics(customMetrics.filter((x) => x.id !== id));
            saveCols(cols.filter((c) => c !== `custom:${id}`));
          }}
          onClose={() => setBuilder(false)}
        />
      )}
    </>
  );
}

/** Ligado, mas o Meta não está entregando: diz o motivo. */
const DELIVERY_NOTE: Record<string, string> = {
  CAMPAIGN_PAUSED: "campanha pausada",
  ADSET_PAUSED: "conjunto pausado",
  IN_PROCESS: "processando no Meta",
  PENDING_REVIEW: "em análise",
  PREAPPROVED: "em análise",
  WITH_ISSUES: "com problemas",
  DISAPPROVED: "reprovado",
  PENDING_BILLING_INFO: "falta pagamento",
};
function deliveryNote(d?: string | null) {
  return d ? (DELIVERY_NOTE[d.toUpperCase()] ?? null) : null;
}

type Level = "campaign" | "adset" | "ad";
type ListRow = {
  level: Level;
  id: string;
  name: string;
  sub?: string;
  status: EntityStatus;
  delivery?: string | null;
  budget: number | null;
  childAds: number;
  ad?: Ad;
};

function TabButton({ active, onClick, icon, label, count, onClear }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string; count?: number; onClear?: () => void }) {
  return (
    <div
      role="tab"
      aria-selected={active}
      className={cx(
        "flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium",
        active ? "border-accent text-accent" : "border-transparent text-muted hover:text-fg",
      )}
    >
      <button type="button" onClick={onClick} className="flex items-center gap-2 whitespace-nowrap">
        {icon}
        {label}
      </button>
      {!!count && onClear && (
        <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-white">
          {count} {count === 1 ? "selecionado" : "selecionados"}
          <button type="button" onClick={onClear} aria-label="Limpar seleção" className="rounded-full hover:bg-white/20">
            <X size={12} />
          </button>
        </span>
      )}
    </div>
  );
}

function Row({
  row, checked, onCheck, onOpen, ctx, shown, cur, onPreview, canWrite, onStatus,
}: {
  row: ListRow;
  checked?: boolean;
  onCheck?: () => void;
  onOpen: () => void;
  ctx: MetricCtx;
  shown: MetricDef[];
  cur: Currency;
  onPreview: (ad: Ad) => void;
  canWrite?: boolean | null;
  onStatus: () => void;
}) {
  const { status, delivery } = row;
  return (
    <tr className={cx("border-b border-line last:border-0", checked ? "bg-accent-soft" : "bg-card hover:bg-subtle/60")}>
      <Td className="w-10">{onCheck && <input type="checkbox" aria-label={`Marcar ${row.name}`} checked={!!checked} onChange={onCheck} className="h-4 w-4" />}</Td>
      <Td>
        {canWrite !== null ? (
          <div className="flex flex-col items-start gap-0.5">
            <StatusSwitch status={status} disabled={!canWrite} title={canWrite ? undefined : "Falta o token de escrita (META_WRITE_TOKEN)"} onClick={onStatus} />
            {status === "ACTIVE" && deliveryNote(delivery) && <span className="text-[11px] text-warning">{deliveryNote(delivery)}</span>}
          </div>
        ) : status === "ACTIVE" ? (
          <Pill tone="green">Ativo</Pill>
        ) : (
          <Pill tone="gray">Pausado</Pill>
        )}
      </Td>
      <Td className="max-w-[340px]" title={row.name}>
        <div className="flex items-center gap-2">
          {row.ad && <CreativeThumb ad={row.ad} onOpen={onPreview} />}
          <div className="min-w-0">
            <button
              type="button"
              onClick={onOpen}
              title={row.level === "campaign" ? "Ver os conjuntos desta campanha" : row.level === "adset" ? "Ver os anúncios deste conjunto" : "Ver o criativo"}
              className="block max-w-full truncate text-left font-medium text-fg hover:text-accent hover:underline"
            >
              {row.name}
            </button>
            {row.sub && <p className="truncate text-xs text-muted">{row.sub}</p>}
          </div>
        </div>
      </Td>
      <Td right className="text-muted">{row.budget === null ? "—" : money(row.budget, "BRL", true)}</Td>
      {shown.map((d) => {
        const v = d.get(ctx);
        const tone = d.key === "profit" && v !== null ? (v >= 0 ? "text-success" : "text-danger") : v === null ? "text-muted" : "";
        return (
          <Td key={d.key} right className={tone}>
            {fmt(v, d.format, cur)}
          </Td>
        );
      })}
    </tr>
  );
}

function move<T>(list: T[], from: number, to: number) {
  const next = [...list];
  const [it] = next.splice(from, 1);
  next.splice(to, 0, it);
  return next;
}

function ColumnPicker({ defs, cols, onChange, onClose }: { defs: MetricDef[]; cols: string[]; onChange: (c: string[]) => void; onClose: () => void }) {
  const groups = [...new Set(defs.map((d) => d.group))];
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const label = (k: string) => defs.find((d) => d.key === k)?.label ?? k;
  const visible = cols.filter((k) => defs.some((d) => d.key === k));
  return (
    <div className="absolute right-0 top-10 z-20 w-[22rem] rounded-2xl border border-line bg-card p-3 shadow-xl">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-semibold text-fg">Colunas</p>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => onChange(DEFAULT_COLUMNS)} className="text-xs text-accent hover:underline">
            padrão
          </button>
          <button type="button" onClick={onClose} aria-label="Fechar" className="rounded p-0.5 hover:bg-subtle">
            <X size={14} />
          </button>
        </div>
      </div>

      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Ordem na tabela · arraste ou use as setas</p>
      <ol className="mb-3 max-h-56 space-y-1 overflow-y-auto">
        {visible.map((k, i) => (
          <li
            key={k}
            draggable
            onDragStart={(e) => {
              setDrag(i);
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(i);
            }}
            onDragEnd={() => {
              setDrag(null);
              setOver(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (drag !== null && drag !== i) onChange(move(visible, drag, i));
              setDrag(null);
              setOver(null);
            }}
            className={cx(
              "flex cursor-grab items-center gap-2 rounded-lg border px-2 py-1.5 text-sm active:cursor-grabbing",
              over === i && drag !== i ? "border-accent bg-accent-soft" : "border-line bg-subtle",
              drag === i && "opacity-50",
            )}
          >
            <GripVertical size={14} className="shrink-0 text-muted" />
            <span className="w-5 text-xs text-muted">{i + 1}</span>
            <span className="min-w-0 flex-1 truncate text-fg">{label(k)}</span>
            <button type="button" aria-label={`Subir ${label(k)}`} disabled={i === 0} onClick={() => onChange(move(visible, i, i - 1))} className="rounded p-0.5 text-muted hover:bg-card hover:text-fg disabled:opacity-30">
              <ArrowUp size={13} />
            </button>
            <button type="button" aria-label={`Descer ${label(k)}`} disabled={i === visible.length - 1} onClick={() => onChange(move(visible, i, i + 1))} className="rounded p-0.5 text-muted hover:bg-card hover:text-fg disabled:opacity-30">
              <ArrowDown size={13} />
            </button>
            <button type="button" aria-label={`Tirar ${label(k)}`} onClick={() => onChange(visible.filter((c) => c !== k))} className="rounded p-0.5 text-muted hover:bg-card hover:text-danger">
              <X size={13} />
            </button>
          </li>
        ))}
        {visible.length === 0 && <li className="text-sm text-muted">Nenhuma coluna. Marque abaixo.</li>}
      </ol>

      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Adicionar ou tirar</p>
      <div className="max-h-56 space-y-3 overflow-y-auto">
        {groups.map((g) => (
          <div key={g}>
            <p className="mb-0.5 text-[11px] text-muted">{g}</p>
            {defs
              .filter((d) => d.group === g)
              .map((d) => (
                <label key={d.key} className="flex items-center gap-2 py-0.5 text-sm text-fg">
                  <input
                    type="checkbox"
                    checked={visible.includes(d.key)}
                    onChange={(e) => onChange(e.target.checked ? [...visible, d.key] : visible.filter((c) => c !== d.key))}
                  />
                  {d.label}
                </label>
              ))}
          </div>
        ))}
      </div>
    </div>
  );
}

const ACTION_LABEL: Record<string, string> = {
  link_click: "Cliques no link (evento)",
  landing_page_view: "Visualização da página",
  "offsite_conversion.fb_pixel_view_content": "Pixel · ViewContent",
  "offsite_conversion.fb_pixel_add_to_cart": "Pixel · AddToCart",
  "offsite_conversion.fb_pixel_initiate_checkout": "Pixel · InitiateCheckout",
  "offsite_conversion.fb_pixel_add_payment_info": "Pixel · AddPaymentInfo",
  "offsite_conversion.fb_pixel_purchase": "Pixel · Purchase",
  "offsite_conversion.fb_pixel_lead": "Pixel · Lead",
  video_view: "Visualizações de vídeo (3s)",
};

function MetricBuilder({
  defs, actionTypes, existing, onSave, onDelete, onClose,
}: {
  defs: MetricDef[];
  actionTypes: string[];
  existing: CustomMetric[];
  onSave: (m: CustomMetric) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [num, setNum] = useState("lpv");
  const [den, setDen] = useState("linkClicks");
  const [format, setFormat] = useState<MetricFormat>("pct");
  const options = [
    ...defs.map((d) => ({ value: d.key, label: d.label })),
    ...actionTypes.map((a) => ({ value: `action:${a}`, label: `Evento: ${ACTION_LABEL[a] ?? a}` })),
  ];
  const label = (k: string) => options.find((o) => o.value === k)?.label ?? k;
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/40 px-4" onClick={onClose}>
      <div className="w-full max-w-lg rounded-2xl border border-line bg-card p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-fg">Criar métrica</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="rounded p-1 hover:bg-subtle">
            <X size={16} />
          </button>
        </div>
        <div className="space-y-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted">Nome</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="ex.: Taxa de AddToCart" className="h-9 rounded-lg border border-line bg-card px-2 text-sm" />
          </label>
          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-muted">Em cima</span>
              <select value={num} onChange={(e) => setNum(e.target.value)} className="h-9 rounded-lg border border-line bg-card px-2 text-sm">
                {options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <span className="pb-2 text-lg text-muted">÷</span>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-muted">Embaixo</span>
              <select value={den} onChange={(e) => setDen(e.target.value)} className="h-9 rounded-lg border border-line bg-card px-2 text-sm">
                {options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted">Mostrar como</span>
            <select value={format} onChange={(e) => setFormat(e.target.value as MetricFormat)} className="h-9 rounded-lg border border-line bg-card px-2 text-sm">
              <option value="pct">Porcentagem (%)</option>
              <option value="ratio">Multiplicador (x)</option>
              <option value="money">Dinheiro (R$)</option>
              <option value="int">Número</option>
            </select>
          </label>
          <p className="rounded-lg bg-subtle px-3 py-2 text-sm text-fg">
            {name || "Sua métrica"} = {label(num)} ÷ {label(den)}
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded-lg border border-line px-3 py-2 text-sm hover:bg-subtle">
              Cancelar
            </button>
            <button
              type="button"
              disabled={!name.trim()}
              onClick={() => onSave({ id: Math.random().toString(36).slice(2, 9), name: name.trim(), num, den, format })}
              className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              Criar e mostrar na tabela
            </button>
          </div>
        </div>
        {existing.length > 0 && (
          <div className="mt-5 border-t border-line pt-3">
            <p className="mb-1.5 text-xs font-medium text-muted">Suas métricas</p>
            {existing.map((m) => (
              <div key={m.id} className="flex items-center justify-between py-1 text-sm">
                <span>
                  {m.name} <span className="text-muted">= {label(m.num)} ÷ {label(m.den)}</span>
                </span>
                <button type="button" onClick={() => onDelete(m.id)} aria-label={`Apagar ${m.name}`} className="rounded p-1 text-muted hover:bg-subtle hover:text-danger">
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

