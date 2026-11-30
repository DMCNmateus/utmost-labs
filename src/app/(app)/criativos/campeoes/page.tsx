"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Crown, ExternalLink } from "lucide-react";
import { useAppState } from "@/components/app-state";
import { useHub } from "@/components/use-hub";
import { RuleBar } from "@/components/rule-bar";
import { Card, Loading, PageTitle, SampleBanner, Td, Th } from "@/components/ui";
import { int, money, ratio } from "@/lib/format";

export default function CampeoesPage() {
  const { ds, settings } = useAppState();
  const hub = useHub();
  const cur = settings.currency;
  const rows = useMemo(() => {
    if (!hub || !ds) return [];
    const levaById = new Map(hub.levas.map((l) => [l.id, l]));
    const offerName = new Map(ds.offers.map((o) => [o.id, o.name]));
    return hub.creatives
      .filter((c) => c.status === "campeao")
      .map((c) => ({ ...c, leva: c.levaId ? levaById.get(c.levaId) : undefined, offer: offerName.get(c.offerId) ?? "" }))
      .sort((a, b) => b.profit - a.profit);
  }, [hub, ds]);

  return (
    <>
      <PageTitle title="Criativos campeões" subtitle="Todos os campeões de todas as ofertas, do maior lucro pro menor." />
      {ds?.isSample && <SampleBanner />}
      <RuleBar />
      {!hub ? (
        <Loading />
      ) : rows.length === 0 ? (
        <Card className="px-6 py-12 text-center">
          <Crown className="mx-auto mb-2 text-muted" />
          <p className="font-medium text-fg">Nenhum campeão com a régua atual</p>
          <p className="mt-1 text-sm text-muted">Quando um criativo bater a régua de campeão, ele aparece aqui.</p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px]">
              <thead className="border-b border-line bg-subtle">
                <tr>
                  <Th>#</Th>
                  <Th>Criativo</Th>
                  <Th>Oferta</Th>
                  <Th>Leva</Th>
                  <Th>Copy / editor</Th>
                  <Th right>Vendas</Th>
                  <Th right>Investido</Th>
                  <Th right>ROAS</Th>
                  <Th right>Lucro</Th>
                  <Th>Vídeo</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c, i) => (
                  <tr key={c.code} className="border-b border-line last:border-0">
                    <Td className="text-muted">{i + 1}</Td>
                    <Td className="font-mono text-xs font-medium text-fg">{c.code}</Td>
                    <Td>{c.offer}</Td>
                    <Td>
                      {c.leva ? (
                        <Link href={`/criativos/levas?leva=${encodeURIComponent(c.leva.id)}`} className="text-accent hover:underline">
                          {c.leva.name}
                        </Link>
                      ) : (
                        <span className="text-muted">Sem leva</span>
                      )}
                    </Td>
                    <Td>{[c.copywriter, c.editor].filter(Boolean).join(" / ") || "—"}</Td>
                    <Td right>{int(c.mainSales)}</Td>
                    <Td right>{money(c.spend, cur)}</Td>
                    <Td right>{ratio(c.roas)}</Td>
                    <Td right className={c.profit >= 0 ? "font-semibold text-success" : "font-semibold text-danger"}>
                      {money(c.profit, cur)}
                    </Td>
                    <Td>
                      {c.videoUrl ? (
                        <a href={c.videoUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">
                          abrir <ExternalLink size={12} />
                        </a>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
