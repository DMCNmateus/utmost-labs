"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useAppState } from "@/components/app-state";
import { AssertChart } from "@/components/assert-chart";
import { useFilteredLevas, type HubFilter } from "@/components/hub-filter";
import { RuleBar } from "@/components/rule-bar";
import { Card, CardHeader, Kpi, Loading, PageTitle, SampleBanner, Segmented, Select, Td, Th, cx } from "@/components/ui";
import { LevaStatusPill } from "@/components/hub-ui";
import { dateBR, int, money, pct, ratio } from "@/lib/format";

export default function AssertividadePage() {
  const { ds, settings, refresh, refreshing, rules } = useAppState();
  const router = useRouter();
  const [offerId, setOfferId] = useState<string>("off_atlas");
  const [picking, setPicking] = useState(false);
  const [mode, setMode] = useState<"validated" | "champion">("validated");
  const [f, setF] = useState<Omit<HubFilter, "offerId">>({ from: "", to: "", copywriter: "all", editor: "all", accountId: "all" });
  const filter = useMemo(() => ({ ...f, offerId }), [f, offerId]);
  const data = useFilteredLevas(filter);
  const cur = settings.currency;

  const totals = useMemo(() => {
    if (!data) return null;
    const ls = data.levas;
    const tested = ls.reduce((s, l) => s + l.tested, 0);
    const validated = ls.reduce((s, l) => s + l.validated, 0);
    const champions = ls.reduce((s, l) => s + l.champions, 0);
    const spend = ls.reduce((s, l) => s + l.spend, 0);
    const revenue = ls.reduce((s, l) => s + l.revenue, 0);
    const creatives = ls.reduce((s, l) => s + l.total, 0);
    return {
      tested, validated, champions, spend, revenue, creatives,
      levas: ls.filter((l) => !l.isWildcard).length,
      roas: spend > 0 ? revenue / spend : null,
    };
  }, [data]);

  const offer = ds?.offers.find((o) => o.id === offerId);
  const anyTested = data?.levas.some((l) => !l.isWildcard && l.status !== "nao_testada");
  const openLeva = (id: string) => router.push(`/criativos/levas?leva=${encodeURIComponent(id)}`);

  return (
    <>
      <PageTitle title="Assertividade das levas" subtitle="Se os criativos estão melhorando de leva pra leva." />
      {ds?.isSample && <SampleBanner />}
      {!ds || !data || !totals ? (
        <Loading />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <div className="rounded-xl border border-line bg-card px-4 py-2.5">
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted">Oferta</p>
              <p className="text-lg font-semibold text-fg">{offerId === "all" ? "Todas as ofertas" : offer?.name}</p>
            </div>
            {picking ? (
              <Select
                label="Escolha a oferta"
                value={offerId}
                onChange={(v) => {
                  setOfferId(v);
                  setPicking(false);
                }}
                options={[{ value: "all", label: "Todas as ofertas" }, ...ds.offers.map((o) => ({ value: o.id, label: o.name }))]}
              />
            ) : (
              <button type="button" onClick={() => setPicking(true)} className="rounded-lg border border-line bg-card px-3 py-2 text-sm font-medium hover:bg-subtle">
                Trocar oferta
              </button>
            )}
          </div>

          <div className="mb-4 flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-card p-3">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium uppercase tracking-wide text-muted">Levas de</span>
              <input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} className="h-9 rounded-lg border border-line bg-card px-2 text-sm" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium uppercase tracking-wide text-muted">até</span>
              <input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} className="h-9 rounded-lg border border-line bg-card px-2 text-sm" />
            </label>
            <Select label="Copywriter" value={f.copywriter} onChange={(v) => setF({ ...f, copywriter: v })} options={[{ value: "all", label: "Todos" }, ...data.copywriters.map((c) => ({ value: c, label: c }))]} />
            <Select label="Editor" value={f.editor} onChange={(v) => setF({ ...f, editor: v })} options={[{ value: "all", label: "Todos" }, ...data.editors.map((c) => ({ value: c, label: c }))]} />
            <Select
              label="Conta de anúncio"
              value={f.accountId}
              onChange={(v) => setF({ ...f, accountId: v })}
              options={[{ value: "all", label: "Todas as contas" }, ...ds.accounts.map((a) => ({ value: a.id, label: a.name }))]}
            />
            <div className="ml-auto flex items-center gap-3">
              <span className="text-sm text-muted">
                <strong className="num text-fg">{int(totals.creatives)}</strong> criativos filtrados
              </span>
              <button
                type="button"
                onClick={refresh}
                disabled={refreshing}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-card px-3 text-sm font-medium hover:bg-subtle disabled:opacity-60"
              >
                <RefreshCw size={14} className={cx(refreshing && "animate-spin")} />
                Atualizar
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi label="Assertividade de validados" value={pct(totals.tested ? totals.validated / totals.tested : null, 1)} sub={`${int(totals.validated)} de ${int(totals.tested)}`} />
            <Kpi label="Assertividade de campeões" value={pct(totals.tested ? totals.champions / totals.tested : null, 1)} sub={`${int(totals.champions)} de ${int(totals.tested)}`} />
            <Kpi label="Total investido" value={totals.tested ? money(totals.spend, cur) : "sem dados"} />
            <Kpi label="Total faturado" value={totals.tested ? money(totals.revenue, cur) : "sem dados"} />
            <Kpi label="ROAS" value={ratio(totals.roas)} />
            <Kpi label="Levas" value={int(totals.levas)} />
            <Kpi label="Criativos testados" value={int(totals.tested)} />
            <Kpi label="Criativos campeões" value={int(totals.champions)} />
          </div>
          <div className="mt-3">
            <RuleBar />
          </div>

          <Card className="mb-4">
            <CardHeader
              title="Evolução da assertividade por leva"
              hint={mode === "validated" ? "Validados ÷ criativos testados, em ordem de data." : "Campeões ÷ criativos testados, em ordem de data."}
              right={
                <Segmented
                  size="sm"
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: "validated", label: "Validados" },
                    { value: "champion", label: "Campeões" },
                  ]}
                />
              }
            />
            <div className="px-3 pb-4 pt-3">
              {anyTested ? (
                <AssertChart levas={data.levas} mode={mode} currency={cur} onOpen={openLeva} showOffer={offerId === "all"} />
              ) : (
                <div className="mx-2 rounded-xl border border-dashed border-line px-6 py-10 text-center">
                  <p className="font-medium text-fg">Nenhuma leva testada ainda</p>
                  <p className="mx-auto mt-1 max-w-lg text-sm text-muted">
                    Suba uma leva com o padrão de nome no anúncio (ex.: <code className="font-mono">ATLAS.L08.G2.C1.F1.CP-JO.ED-MA</code>). Assim
                    que os anúncios gastarem, a leva aparece aqui com a assertividade.
                  </p>
                </div>
              )}
            </div>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader title="Todas as levas" hint="Clique numa leva pra ver os criativos dela." />
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[1150px]">
                <thead className="border-y border-line bg-subtle">
                  <tr>
                    <Th>Leva</Th>
                    <Th>Oferta</Th>
                    <Th>Data</Th>
                    <Th right>Criativos</Th>
                    <Th right>Testados</Th>
                    <Th right>Validados</Th>
                    <Th right>Campeões</Th>
                    <Th right>Assertividade</Th>
                    <Th right>Investido</Th>
                    <Th right>Lucro</Th>
                    <Th right>ROAS</Th>
                    <Th>Status</Th>
                    <Th right>Contas</Th>
                  </tr>
                </thead>
                <tbody>
                  {data.levas.map((l) => (
                    <tr key={l.id} onClick={() => openLeva(l.id)} className="cursor-pointer border-b border-line last:border-0 hover:bg-subtle">
                      <Td className="max-w-[240px] truncate font-medium text-fg" title={l.name}>
                        {l.name}
                        {l.isWildcard && <span className="ml-2 text-xs font-normal text-muted">fora do gráfico</span>}
                      </Td>
                      <Td>{l.offerName}</Td>
                      <Td className="text-muted">{l.createdAt ? dateBR(l.createdAt) : "—"}</Td>
                      <Td right>{int(l.total)}</Td>
                      <Td right>{int(l.tested)}</Td>
                      <Td right>{int(l.validated)}</Td>
                      <Td right>{int(l.champions)}</Td>
                      <Td right className="font-semibold">{pct(mode === "validated" ? l.rateValidated : l.rateChampion, 1)}</Td>
                      <Td right>{l.spend > 0 ? money(l.spend, cur) : "—"}</Td>
                      <Td right className={l.spend > 0 ? (l.profit >= 0 ? "text-success" : "text-danger") : ""}>{l.spend > 0 ? money(l.profit, cur) : "—"}</Td>
                      <Td right>{ratio(l.roas)}</Td>
                      <Td>
                        <LevaStatusPill s={l.status} />
                      </Td>
                      <Td right>{int(l.accounts)}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <p className="mt-3 text-xs text-muted">
            Criativo testado = gasto acima de {money(rules.minSpend, cur)}. Criativo sem gasto fica fora da conta.{" "}
            <Link href="/criativos/regras" className="text-accent hover:underline">
              Ver regras
            </Link>
          </p>
        </>
      )}
    </>
  );
}
