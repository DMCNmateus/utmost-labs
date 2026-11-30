"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { useAppState } from "@/components/app-state";
import { FiltersBar, SyncLine } from "@/components/filters";
import { Card, Loading, PageTitle, Pill, SampleBanner, Segmented, Td, Th } from "@/components/ui";
import { dateTimeIn, int, money } from "@/lib/format";
import { convert, indexOf } from "@/lib/metrics";
import { localize } from "@/lib/time";
import type { Ad, AdAccount, Campaign, Currency, Dataset, ProductRole, Sale } from "@/lib/types";

const ROLE: Record<ProductRole, string> = {
  main: "Principal",
  bump: "Order bump",
  upsell1: "Upsell 1",
  upsell2: "Upsell 2",
  downsell: "Downsell",
};

const PAGE = 100;

export default function VendasPage() {
  const { ds, filters, settings } = useAppState();
  const [tab, setTab] = useState<"all" | "none">("all");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const cur = settings.currency;

  const data = useMemo(() => {
    if (!ds) return null;
    const idx = indexOf(ds);
    const camp = new Map(ds.campaigns.map((c) => [c.id, c]));
    const ad = new Map(ds.ads.map((a) => [a.id, a]));
    const acc = new Map(ds.accounts.map((a) => [a.id, a]));
    const p = filters.period;
    const rows = ds.sales
      .filter((s) => {
        const d = localize(s.approvedAt, settings.timezone).date;
        if (d < p.start || d > p.end) return false;
        const prod = idx.productById.get(s.productId);
        if (filters.offerId !== "all" && prod?.offerId !== filters.offerId) return false;
        if (filters.accountId !== "all" && (!s.adId || idx.adToAccount.get(s.adId) !== filters.accountId)) return false;
        return true;
      })
      .sort((a, b) => b.approvedAt - a.approvedAt);
    const none = rows.filter((s) => !s.adId);
    return { rows, none, idx, camp, ad, acc };
  }, [ds, filters, settings.timezone]);

  const list = useMemo(() => {
    if (!data) return [];
    const base = tab === "all" ? data.rows : data.none;
    if (!q) return base;
    const s = q.toLowerCase();
    return base.filter((x) => {
      const prod = data.idx.productById.get(x.productId)?.name ?? "";
      const c = x.campaignId ? data.camp.get(x.campaignId)?.name ?? "" : "";
      const a = x.adId ? data.ad.get(x.adId)?.name ?? "" : "";
      return [prod, c, a, x.buyerEmail, x.transactionId].some((v) => v.toLowerCase().includes(s));
    });
  }, [data, tab, q]);

  return (
    <>
      <PageTitle title="Vendas" subtitle="Cada venda que chegou pelo webhook, com o anúncio de origem." />
      {ds?.isSample && <SampleBanner />}
      <FiltersBar />
      <SyncLine />
      {!ds || !data ? (
        <Loading />
      ) : (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
            <Segmented
              value={tab}
              onChange={(v) => {
                setTab(v);
                setLimit(PAGE);
              }}
              options={[
                { value: "all", label: `Todas (${int(data.rows.length)})` },
                { value: "none", label: `Sem origem (${int(data.none.length)})` },
              ]}
            />
            <div className="relative">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar produto, campanha, e-mail ou transação"
                className="h-9 w-80 max-w-full rounded-lg border border-line bg-card pl-8 pr-3 text-sm outline-none focus:border-accent"
              />
            </div>
          </div>
          {tab === "none" && (
            <p className="border-b border-line bg-warning-soft px-4 py-2.5 text-sm text-warning">
              Vendas que chegaram sem rastreio. Normalmente é um link de checkout sem o script de rastreio na página, ou uma venda feita
              por fora do funil (link direto, e-mail, afiliado).
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px]">
              <thead className="border-b border-line bg-subtle">
                <tr>
                  <Th>Hora</Th>
                  <Th>Produto</Th>
                  <Th right>Valor</Th>
                  <Th right>Líquido</Th>
                  <Th>Status</Th>
                  <Th>Gateway</Th>
                  <Th>Plataforma</Th>
                  <Th>Campanha</Th>
                  <Th>Anúncio</Th>
                </tr>
              </thead>
              <tbody>
                {list.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-sm text-muted">
                      Nenhuma venda nesse período.
                    </td>
                  </tr>
                )}
                {list.slice(0, limit).map((s) => (
                  <SaleRow key={s.id} s={s} data={data} cur={cur} tz={settings.timezone} ds={ds} />
                ))}
              </tbody>
            </table>
          </div>
          {list.length > limit && (
            <div className="border-t border-line p-3 text-center">
              <button type="button" onClick={() => setLimit(limit + PAGE)} className="rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-subtle">
                Mostrar mais ({int(list.length - limit)} restantes)
              </button>
            </div>
          )}
        </Card>
      )}
    </>
  );
}

type Data = {
  idx: ReturnType<typeof indexOf>;
  camp: Map<string, Campaign>;
  ad: Map<string, Ad>;
  acc: Map<string, AdAccount>;
};

function SaleRow({ s, data, cur, tz, ds }: { s: Sale; data: Data; cur: Currency; tz: string; ds: Dataset }) {
  const prod = data.idx.productById.get(s.productId);
  const day = localize(s.approvedAt, tz).date;
  const c = s.campaignId ? data.camp.get(s.campaignId) : undefined;
  const a = s.adId ? data.ad.get(s.adId) : undefined;
  const accId = s.adId ? data.idx.adToAccount.get(s.adId) : undefined;
  const platform = accId ? data.acc.get(accId)?.platform : undefined;
  return (
    <tr className="border-b border-line last:border-0">
      <Td className="text-muted">{dateTimeIn(s.approvedAt, tz)}</Td>
      <Td>
        <p className="text-fg">{prod?.name ?? s.productId}</p>
        <p className="text-xs text-muted">{prod?.role ? ROLE[prod.role] : "sem papel definido"}</p>
      </Td>
      <Td right title={s.currency !== cur ? `${money(s.gross, s.currency)} na moeda original` : undefined}>
        {money(convert(ds, s.gross, s.currency, cur, day), cur)}
        {s.currency !== cur && <span className="block text-[11px] text-muted">{money(s.gross, s.currency)}</span>}
      </Td>
      <Td right className="text-muted">{money(convert(ds, s.net ?? NaN, s.currency, cur, day), cur)}</Td>
      <Td>
        {s.status === "approved" ? (
          <Pill tone="green">Aprovada</Pill>
        ) : s.status === "refunded" ? (
          <Pill tone="amber">Reembolsada</Pill>
        ) : (
          <Pill tone="red">Chargeback</Pill>
        )}
      </Td>
      <Td className="capitalize">{s.gateway === "cartpanda" ? "Cartpanda" : "Hotmart"}</Td>
      <Td>{platform === "meta" ? "Meta" : platform === "tiktok" ? "TikTok" : <span className="text-muted">sem origem</span>}</Td>
      <Td className="max-w-[260px] truncate" title={c?.name}>
        {c?.name ?? <span className="text-muted">—</span>}
      </Td>
      <Td className="max-w-[240px] truncate" title={a?.name}>
        {a?.name ?? <span className="text-muted">—</span>}
      </Td>
    </tr>
  );
}
