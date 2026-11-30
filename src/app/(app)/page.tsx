"use client";

import { useMemo } from "react";
import { AlertTriangle, BadgeCheck, Eye, MousePointerClick, ShoppingCart } from "lucide-react";
import { FlowFunnel } from "@/components/flow-funnel";
import { useAppState } from "@/components/app-state";
import { FiltersBar, SyncLine } from "@/components/filters";
import { HourlyChart } from "@/components/hourly-chart";
import { Card, CardHeader, Kpi, Loading, PageTitle, SampleBanner, cx } from "@/components/ui";
import { int, money, pct, ratio } from "@/lib/format";
import { pctChange, summarize } from "@/lib/metrics";
import { metaMetrics } from "@/lib/meta-metrics";

export default function DashboardPage() {
  const { ds, filters, settings } = useAppState();
  const sum = useMemo(() => (ds ? summarize(ds, filters, settings) : null), [ds, filters, settings]);
  const meta = useMemo(() => (ds ? metaMetrics(ds, filters).total : null), [ds, filters]);
  const hasMeta = !!ds && ds.insights.length > 0;
  const cur = settings.currency;
  const adTaxLabel = settings.adTaxPct.toString().replace(".", ",");

  return (
    <>
      <PageTitle title="Dashboard" subtitle="Vendas do gateway cruzadas com o gasto dos anúncios, no mesmo período e fuso." />
      {ds?.isSample && <SampleBanner />}
      <FiltersBar />
      <SyncLine />
      {!ds || !sum ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
            <Kpi label="Faturamento bruto" value={money(sum.totals.revenue, cur)} delta={pctChange(sum.totals.revenue, sum.prev.revenue)} />
            <Kpi label="Faturamento líquido" value={money(sum.totals.net, cur)} delta={pctChange(sum.totals.net, sum.prev.net)} />
            <Kpi label="Gasto com anúncios" value={money(sum.totals.spend, cur)} delta={pctChange(sum.totals.spend, sum.prev.spend)} invert />
            <Kpi label={`Imposto Meta (${adTaxLabel}%)`} value={money(sum.totals.adTax, cur)} delta={pctChange(sum.totals.adTax, sum.prev.adTax)} invert />
            <Kpi
              label="Lucro"
              value={money(sum.totals.profit, cur)}
              delta={pctChange(sum.totals.profit, sum.prev.profit)}
              tone={sum.totals.profit === null ? undefined : sum.totals.profit >= 0 ? "pos" : "neg"}
            />
            <Kpi label="ROAS" value={ratio(sum.totals.roas)} delta={pctChange(sum.totals.roas, sum.prev.roas)} />
            <Kpi label="ROI" value={ratio(sum.totals.roi)} delta={pctChange(sum.totals.roi, sum.prev.roi)} />
            <Kpi label="Vendas (produto principal)" value={int(sum.totals.mainSales)} delta={pctChange(sum.totals.mainSales, sum.prev.mainSales)} />
            <Kpi label="CPA" value={money(sum.totals.cpa, cur)} delta={pctChange(sum.totals.cpa, sum.prev.cpa)} invert />
            <Kpi label="Ticket médio" value={money(sum.totals.aov, cur)} delta={pctChange(sum.totals.aov, sum.prev.aov)} />
          </div>
          <p className="mt-2 text-xs text-muted">
            {filters.period.prevMaxHour !== null ? `Variação contra ontem até as ${String(filters.period.prevMaxHour).padStart(2, "0")}:59, pra comparar igual com igual.` : "Variação contra o período anterior de mesmo tamanho."} Faturamento líquido = bruto − taxas das plataformas. Lucro = líquido − gasto − imposto Meta − imposto sobre o
            faturamento {settings.revenueTaxPct}% − custo por venda.
          </p>

          <div className="mt-4 grid gap-3 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader title="Vendas por hora" hint={`Produto principal, somando os dias do período, no fuso ${settings.timezone}.`} />
              <div className="px-3 pb-3 pt-2">
                <HourlyChart values={sum.salesByHour} format={(v) => `${int(v)} ${v === 1 ? "venda" : "vendas"}`} />
              </div>
            </Card>

            <Card>
              <CardHeader title="Upsells" hint="Da compra principal aos upsells, pelo gateway." />
              <Funnel
                steps={[
                  { label: "Compra principal", value: sum.funnel.purchases },
                  { label: "Upsell 1", value: sum.funnel.upsell1 },
                  { label: "Upsell 2", value: sum.funnel.upsell2 },
                ]}
              />
            </Card>
          </div>

          <Card className="mt-3">
            <CardHeader
              title="Funil do anúncio à venda"
              hint="Cliques, visualizações e finalizações vêm do Meta (eventos do pixel atribuídos ao anúncio). Vendas vêm do gateway."
            />
            <div className="px-4 pb-4 pt-3">
              <FlowFunnel
                steps={[
                  { label: "Cliques no link", icon: MousePointerClick, value: hasMeta ? meta?.linkClicks ?? null : null },
                  { label: "Viu a página", icon: Eye, value: hasMeta ? meta?.landingPageViews ?? null : null, rateName: "Carregamento" },
                  { label: "Foi pro checkout", icon: ShoppingCart, value: hasMeta ? meta?.initiateCheckouts ?? null : null, rateName: "Taxa de finalização" },
                  { label: "Comprou", icon: BadgeCheck, value: sum.totals.mainSales, rateName: "Conversão do checkout" },
                ]}
              />
              <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted">
                <span>
                  Conversão da página (vendas ÷ visualizações):{" "}
                  <strong className="text-fg">{pct(hasMeta && meta?.landingPageViews ? (sum.totals.mainSales ?? 0) / meta.landingPageViews : null, 2)}</strong>
                </span>
                <span>
                  Checkouts iniciados pelo gateway: <strong className="text-fg">{int(sum.funnel.checkouts)}</strong>
                </span>
              </div>
            </div>
          </Card>

          <div className="mt-3 grid gap-3 md:grid-cols-3">
            <Card className="p-4">
              <p className="text-xs font-medium text-muted">Reembolsos</p>
              <p className="num mt-1.5 text-2xl font-semibold text-fg">{money(sum.totals.refunds?.value ?? null, cur)}</p>
              <p className="mt-1 text-xs text-muted">{sum.totals.refunds ? `${int(sum.totals.refunds.count)} ${sum.totals.refunds.count === 1 ? "pedido" : "pedidos"}` : "sem dados"}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-medium text-muted">Chargebacks</p>
              <p className="num mt-1.5 text-2xl font-semibold text-fg">{money(sum.totals.chargebacks?.value ?? null, cur)}</p>
              <p className="mt-1 text-xs text-muted">{sum.totals.chargebacks ? `${int(sum.totals.chargebacks.count)} ${sum.totals.chargebacks.count === 1 ? "pedido" : "pedidos"}` : "sem dados"}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-medium text-muted">Vendas atribuídas a um anúncio</p>
              <p
                className={cx(
                  "num mt-1.5 text-2xl font-semibold",
                  sum.attribution.pct !== null && sum.attribution.pct < 0.8 ? "text-danger" : "text-fg",
                )}
              >
                {pct(sum.attribution.pct)}
              </p>
              <p className="mt-1 text-xs text-muted">
                {sum.attribution.total ? `${int(sum.attribution.attributed)} de ${int(sum.attribution.total)} vendas do produto principal` : "sem dados"}
              </p>
              {sum.attribution.pct !== null && sum.attribution.pct < 0.8 && (
                <p className="mt-2 flex items-start gap-1.5 text-xs text-danger">
                  <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                  Abaixo de 80%: veja na aba &quot;Sem origem&quot; de Vendas qual página ou link está perdendo o rastreio.
                </p>
              )}
            </Card>
          </div>
        </>
      )}
    </>
  );
}

function Funnel({ steps }: { steps: { label: string; value: number | null }[] }) {
  const first = steps[0].value ?? steps[1].value ?? 0;
  return (
    <div className="space-y-3 px-5 pb-5 pt-3">
      {steps.map((s, i) => {
        const prev = i > 0 ? steps[i - 1].value : null;
        const w = s.value !== null && first ? Math.max(4, (s.value / first) * 100) : 0;
        return (
          <div key={s.label}>
            <div className="mb-1 flex items-baseline justify-between text-sm">
              <span className="text-fg">{s.label}</span>
              <span className="num font-semibold text-fg">{int(s.value)}</span>
            </div>
            <div className="h-2 rounded-full bg-subtle">
              <div className="h-2 rounded-full bg-accent" style={{ width: `${w}%` }} />
            </div>
            {i > 0 && (
              <p className="mt-0.5 text-[11px] text-muted">
                {s.value !== null && prev ? `${pct(s.value / prev, 1)} da etapa anterior` : "sem dados"}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
