"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { ArrowLeft, Plus, Search } from "lucide-react";
import { useAppState } from "@/components/app-state";
import { useHub } from "@/components/use-hub";
import { CreativeStatusPill, LevaStatusPill } from "@/components/hub-ui";
import { RuleBar } from "@/components/rule-bar";
import { Card, Loading, PageTitle, SampleBanner, Segmented, Td, Th } from "@/components/ui";
import { STATUS_LABEL, type CreativeStatus, type HubData, type LevaRow } from "@/lib/creative-hub";
import { dateBR, int, money, pct, ratio } from "@/lib/format";
import type { Ad, Currency } from "@/lib/types";
import { CreativeModal, CreativeThumb } from "@/components/creative-preview";

export default function LevasPage() {
  return (
    <Suspense fallback={<Loading />}>
      <LevasInner />
    </Suspense>
  );
}

function LevasInner() {
  const params = useSearchParams();
  const { ds, settings } = useAppState();
  const hub = useHub();
  const levaId = params.get("leva");
  const offerId = params.get("oferta");
  const cur = settings.currency;

  if (!ds || !hub) {
    return (
      <>
        <PageTitle title="Levas de criativos" />
        <Loading />
      </>
    );
  }

  const leva = levaId ? hub.levas.find((l) => l.id === levaId) : null;
  if (leva) return <LevaDetail leva={leva} cur={cur} sample={ds.isSample} />;
  if (offerId) return <OfferLevas hub={hub} offerId={offerId} cur={cur} sample={ds.isSample} />;
  return <OfferCards hub={hub} cur={cur} sample={ds.isSample} offers={ds.offers} />;
}

function offerStats(levas: LevaRow[]) {
  const tested = levas.reduce((s, l) => s + l.tested, 0);
  const validated = levas.reduce((s, l) => s + l.validated, 0);
  const spend = levas.reduce((s, l) => s + l.spend, 0);
  const revenue = levas.reduce((s, l) => s + l.revenue, 0);
  return {
    creatives: levas.reduce((s, l) => s + l.total, 0),
    tested,
    validated,
    rate: tested ? validated / tested : null,
    spend,
    sales: levas.reduce((s, l) => s + l.sales, 0),
    roas: spend > 0 ? revenue / spend : null,
    revenue,
    profit: levas.reduce((s, l) => s + l.profit, 0),
  };
}

function Stat({ k, v, tone }: { k: string; v: string; tone?: "pos" | "neg" }) {
  return (
    <div>
      <p className="text-[11px] text-muted">{k}</p>
      <p className={`num text-sm font-semibold ${tone === "pos" ? "text-success" : tone === "neg" ? "text-danger" : "text-fg"}`}>{v}</p>
    </div>
  );
}

function OfferCards({ hub, cur, sample, offers }: { hub: HubData; cur: Currency; sample: boolean; offers: { id: string; name: string; code: string }[] }) {
  return (
    <>
      <PageTitle title="Levas de criativos" subtitle="Cada oferta com as levas que você subiu e quantos criativos acertaram." />
      {sample && <SampleBanner />}
      <RuleBar />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {offers.map((o) => {
          const st = offerStats(hub.levas.filter((l) => l.offerId === o.id));
          return (
            <Link key={o.id} href={`/criativos/levas?oferta=${o.id}`} className="group">
              <Card className="h-full p-5 transition group-hover:border-accent">
                <div className="mb-4 flex items-start justify-between">
                  <div>
                    <p className="text-xs font-medium text-muted">{o.code}</p>
                    <p className="text-lg font-semibold text-fg">{o.name}</p>
                  </div>
                  <div className="text-right">
                    <p className="num text-2xl font-semibold text-accent">{pct(st.rate, 1)}</p>
                    <p className="text-[11px] text-muted">assertividade</p>
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-3">
                  <Stat k="Criativos" v={int(st.creatives)} />
                  <Stat k="Validados" v={int(st.validated)} />
                  <Stat k="Vendas" v={int(st.sales)} />
                  <Stat k="ROAS" v={ratio(st.roas)} />
                </div>
                <div className="mt-3 grid grid-cols-3 gap-3 border-t border-line pt-3">
                  <Stat k="Investido" v={money(st.spend, cur, true)} />
                  <Stat k="Faturamento" v={money(st.revenue, cur, true)} />
                  <Stat k="Lucro" v={money(st.profit, cur, true)} tone={st.profit >= 0 ? "pos" : "neg"} />
                </div>
              </Card>
            </Link>
          );
        })}
      </div>
    </>
  );
}

function OfferLevas({ hub, offerId, cur, sample }: { hub: HubData; offerId: string; cur: Currency; sample: boolean }) {
  const levas = hub.levas.filter((l) => l.offerId === offerId);
  const name = levas[0]?.offerName ?? "Oferta";
  const st = offerStats(levas);
  return (
    <>
      <Link href="/criativos/levas" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
        <ArrowLeft size={14} /> Todas as ofertas
      </Link>
      <PageTitle
        title={name}
        subtitle={`${int(st.creatives)} criativos · ${int(st.validated)} validados de ${int(st.tested)} testados (${pct(st.rate, 1)})`}
        right={
          <button
            type="button"
            disabled
            title="Cadastrar leva e criativos na tela fica disponível quando o banco estiver ligado (Etapa 6)."
            className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white opacity-50"
          >
            <Plus size={15} /> Nova leva
          </button>
        }
      />
      {sample && <SampleBanner />}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {levas.map((l) => (
          <Link key={l.id} href={`/criativos/levas?leva=${encodeURIComponent(l.id)}`} className="group">
            <Card className="h-full p-4 transition group-hover:border-accent">
              <div className="mb-3 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-fg">{l.name}</p>
                  <p className="text-xs text-muted">{l.createdAt ? dateBR(l.createdAt) : "anúncios sem leva no nome"}</p>
                </div>
                <LevaStatusPill s={l.status} />
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                <Stat k="Assertividade" v={pct(l.rateValidated, 0)} />
                <Stat k="Testados / criativos" v={`${l.tested} / ${l.total}`} />
                <Stat k="Investido" v={l.spend > 0 ? money(l.spend, cur, true) : "—"} />
                <Stat k="Lucro" v={l.spend > 0 ? money(l.profit, cur, true) : "—"} tone={l.profit >= 0 ? "pos" : "neg"} />
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}

function LevaDetail({ leva, cur, sample }: { leva: LevaRow; cur: Currency; sample: boolean }) {
  const { finishedLevas, toggleFinishedLeva, ds } = useAppState();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<CreativeStatus | "all">("all");
  const [preview, setPreview] = useState<Ad | null>(null);
  const adById = new Map(ds?.ads.map((a) => [a.id, a]) ?? []);
  const accounts = new Map(ds?.accounts.map((a) => [a.id, a]) ?? []);
  const list = useMemo(
    () =>
      leva.creatives
        .filter((c) => status === "all" || c.status === status)
        .filter((c) => !q || [c.code, c.copywriter, c.editor, c.hook, c.copy, c.format].some((v) => v?.toLowerCase().includes(q.toLowerCase())))
        .sort((a, b) => b.profit - a.profit),
    [leva, q, status],
  );
  const manual = finishedLevas.includes(leva.id);

  return (
    <>
      <Link href={`/criativos/levas?oferta=${leva.offerId}`} className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
        <ArrowLeft size={14} /> {leva.offerName}
      </Link>
      <PageTitle
        title={leva.name}
        subtitle={leva.createdAt ? `Criada em ${dateBR(leva.createdAt)}` : "Anúncios cujo nome não traz o código da leva"}
        right={
          !leva.isWildcard && leva.status !== "nao_testada" ? (
            <button type="button" onClick={() => toggleFinishedLeva(leva.id)} className="rounded-lg border border-line bg-card px-3 py-2 text-sm font-medium hover:bg-subtle">
              {manual ? "Desmarcar finalizada" : "Marcar como finalizada"}
            </button>
          ) : undefined
        }
      />
      {sample && <SampleBanner />}

      <div className="mb-4 grid gap-3 md:grid-cols-[minmax(240px,1fr)_3fr]">
        <Card className="flex flex-col justify-center bg-accent-soft p-5">
          <p className="text-xs font-medium text-accent">Assertividade da leva</p>
          <p className="num mt-1 text-4xl font-bold text-accent">{pct(leva.rateValidated, 1)}</p>
          <p className="mt-1 text-sm text-fg">
            {leva.validated} validados de {leva.tested} testados · {leva.champions} campeões
          </p>
          <div className="mt-2">
            <LevaStatusPill s={leva.status} />
          </div>
        </Card>
        <Card className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-4">
          <Stat k="Criativos" v={int(leva.total)} />
          <Stat k="Testados" v={int(leva.tested)} />
          <Stat k="Investido" v={leva.spend > 0 ? money(leva.spend, cur) : "sem dados"} />
          <Stat k="Vendas" v={int(leva.sales)} />
          <Stat k="Faturamento" v={leva.spend > 0 ? money(leva.revenue, cur) : "sem dados"} />
          <Stat k="Lucro" v={leva.spend > 0 ? money(leva.profit, cur) : "sem dados"} tone={leva.profit >= 0 ? "pos" : "neg"} />
          <Stat k="ROAS" v={ratio(leva.roas)} />
          <Stat k="Contas usadas" v={int(leva.accounts)} />
        </Card>
      </div>
      <RuleBar />

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar criativo, copy ou editor"
              className="h-9 w-64 max-w-full rounded-lg border border-line bg-card pl-8 pr-3 text-sm outline-none focus:border-accent"
            />
          </div>
          <Segmented<CreativeStatus | "all">
            size="sm"
            value={status}
            onChange={setStatus}
            options={[
              { value: "all", label: "Todos" },
              ...(["campeao", "validado", "em_teste", "reprovado", "nao_testado"] as CreativeStatus[]).map((s) => ({ value: s, label: STATUS_LABEL[s] })),
            ]}
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1050px]">
            <thead className="border-b border-line bg-subtle">
              <tr>
                <Th>Criativo</Th>
                <Th>Copy</Th>
                <Th>Editor</Th>
                <Th>Plataforma</Th>
                <Th right>Vendas</Th>
                <Th right>CPA</Th>
                <Th right>Investimento</Th>
                <Th right>ROAS</Th>
                <Th right>Lucro</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {list.length === 0 && (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-sm text-muted">
                    Nenhum criativo com esse filtro.
                  </td>
                </tr>
              )}
              {list.map((c) => (
                <tr key={c.code} className="border-b border-line last:border-0">
                  <Td>
                    <div className="flex items-center gap-2.5">
                    {(() => {
                      // o criativo usa a miniatura do primeiro anúncio dele que tiver imagem
                      const ad = c.adIds.map((id) => adById.get(id)).find((a) => a?.thumbnailUrl || a?.imageUrl) ?? adById.get(c.adIds[0]);
                      return ad ? <CreativeThumb ad={ad} size={40} onOpen={setPreview} /> : null;
                    })()}
                    <div>
                    <p className="font-mono text-xs font-medium text-fg">{c.code}</p>
                    <p className="text-[11px] text-muted">
                      {[c.hook, c.format].filter(Boolean).join(" · ")}
                      {c.videoUrl && (
                        <>
                          {" · "}
                          <a href={c.videoUrl} target="_blank" rel="noreferrer" className="text-accent hover:underline">
                            vídeo
                          </a>
                        </>
                      )}
                    </p>
                    </div>
                    </div>
                  </Td>
                  <Td>{c.copywriter ?? <span className="text-muted">—</span>}</Td>
                  <Td>{c.editor ?? <span className="text-muted">—</span>}</Td>
                  <Td>{c.accounts.length ? [...new Set(c.accounts.map((a) => accounts.get(a)?.platform))].map((p) => (p === "meta" ? "Meta" : "TikTok")).join(", ") : "—"}</Td>
                  <Td right>{c.tested ? int(c.mainSales) : "—"}</Td>
                  <Td right>{c.tested ? money(c.cpa, cur) : "—"}</Td>
                  <Td right>{c.spend > 0 ? money(c.spend, cur) : "sem gasto"}</Td>
                  <Td right>{c.tested ? ratio(c.roas) : "—"}</Td>
                  <Td right className={c.tested ? (c.profit >= 0 ? "text-success" : "text-danger") : ""}>{c.tested ? money(c.profit, cur) : "—"}</Td>
                  <Td>
                    <CreativeStatusPill s={c.status} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      {preview && <CreativeModal ad={preview} sample={sample} onClose={() => setPreview(null)} />}
    </>
  );
}
