"use client";

import Link from "next/link";
import { use, useEffect, useMemo, useState } from "react";
import { ArrowLeft, BadgeCheck, Mail, ShoppingCart, Users, X } from "lucide-react";
import { useAppState } from "@/components/app-state";
import { FiltersBar } from "@/components/filters";
import { FlowFunnel } from "@/components/flow-funnel";
import { Card, CardHeader, Loading, PageTitle, Segmented, Td, Th, cx } from "@/components/ui";
import { int, pct } from "@/lib/format";
import {
  loadQuiz, rotulo, rotuloEvento, type Filtro, type Nivel, type QuizOrigem, type QuizPasso, type QuizResposta,
} from "@/lib/quizzes";

type Dados = { funil: QuizPasso[]; respostas: QuizResposta[]; origem: QuizOrigem[] };

const NIVEIS: { value: Nivel; label: string }[] = [
  { value: "campanha", label: "Campanha" },
  { value: "conjunto", label: "Conjunto" },
  { value: "anuncio", label: "Anúncio" },
];

function taxa(a: number, b: number) {
  return b > 0 ? pct(a / b, a / b < 0.1 ? 1 : 0) : "—";
}

export default function QuizPage({ params }: { params: Promise<{ quiz: string }> }) {
  const quiz = decodeURIComponent(use(params).quiz);
  const { ds, resolved, settings } = useAppState();
  const [nivel, setNivel] = useState<Nivel>("anuncio");
  const [filtro, setFiltro] = useState<Filtro>(null);
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    loadQuiz(quiz, resolved.start, resolved.end, settings.timezone, filtro, nivel)
      .then((d) => {
        if (!vivo) return;
        setDados(d);
        setErro(null);
      })
      .catch((e: Error) => vivo && setErro(e.message));
    return () => {
      vivo = false;
    };
  }, [quiz, resolved.start, resolved.end, settings.timezone, filtro, nivel]);

  // nome de campanha, conjunto e anúncio pelo id (vem da sincronização com o Meta)
  const nomes = useMemo(() => {
    const m = new Map<string, string>();
    ds?.campaigns.forEach((c) => m.set(c.id, c.name));
    ds?.adsets.forEach((a) => m.set(a.id, a.name));
    ds?.ads.forEach((a) => m.set(a.id, a.name));
    return m;
  }, [ds]);
  const nomeDe = (id: string | null) => (id ? nomes.get(id) ?? id : "Sem anúncio (orgânico, link direto)");

  const filtroNome = filtro ? `${NIVEIS.find((n) => n.value === filtro.nivel)?.label ?? "Origem"}: ${nomeDe(filtro.id)}` : null;

  return (
    <>
      <Link href="/quizzes" className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg">
        <ArrowLeft size={15} /> Todos os quizzes
      </Link>
      <PageTitle title={rotulo(quiz)} subtitle="Funil tela por tela: quantas pessoas chegaram em cada etapa e onde elas saíram." />
      <FiltersBar showAccount={false} showOffer={false} />
      {filtroNome && (
        <div className="mb-4 flex items-center gap-2">
          <span className="inline-flex items-center gap-2 rounded-full bg-accent-soft px-3 py-1 text-sm text-accent">
            Só quem veio de {filtroNome}
            <button type="button" aria-label="Tirar filtro" onClick={() => setFiltro(null)} className="rounded-full p-0.5 hover:bg-accent/10">
              <X size={14} />
            </button>
          </span>
        </div>
      )}
      {erro ? (
        <Card className="p-5 text-sm text-danger">Não consegui ler este quiz: {erro}</Card>
      ) : !dados ? (
        <Loading />
      ) : (
        <Conteudo
          dados={dados}
          nivel={nivel}
          setNivel={(v) => {
            setNivel(v);
            setFiltro(null);
          }}
          filtro={filtro}
          setFiltro={setFiltro}
          nomeDe={nomeDe}
        />
      )}
    </>
  );
}

function Conteudo({
  dados, nivel, setNivel, filtro, setFiltro, nomeDe,
}: {
  dados: Dados;
  nivel: Nivel;
  setNivel: (v: Nivel) => void;
  filtro: Filtro;
  setFiltro: (f: Filtro) => void;
  nomeDe: (id: string | null) => string;
}) {
  const etapas = dados.funil
    .filter((p) => p.kind === "etapa")
    .sort((a, b) => (a.ordem ?? 1e9) - (b.ordem ?? 1e9) || b.pessoas - a.pessoas);
  const ev = (name: string) => dados.funil.find((p) => p.kind === "evento" && p.name === name)?.pessoas ?? 0;
  const vendas = dados.funil.find((p) => p.kind === "venda")?.pessoas ?? 0;
  const visitas = Math.max(0, ...etapas.map((e) => e.pessoas));
  const outros = dados.funil.filter((p) => p.kind === "evento" && p.name !== "lead" && p.name !== "checkout");

  if (visitas === 0) {
    return <Card className="p-6 text-sm text-muted">Ninguém passou por este quiz nesse período{filtro ? " vindo dessa origem" : ""}.</Card>;
  }

  return (
    <div className="space-y-4">
      <FlowFunnel
        steps={[
          { label: "Visitas", icon: Users, value: visitas },
          { label: "Leads", icon: Mail, value: ev("lead"), rateName: "das visitas" },
          { label: "Checkout", icon: ShoppingCart, value: ev("checkout"), rateName: "dos leads" },
          { label: "Vendas", icon: BadgeCheck, value: vendas, rateName: "dos checkouts" },
        ]}
      />
      <p className="-mt-2 px-1 text-xs text-muted">
        A compra é ligada ao quiz pelo link do checkout (o quiz leva um código da pessoa até a Cartpanda) ou pelo mesmo e-mail do lead,
        em até 30 dias. Compra feita em outro aparelho, sem passar pelo link, não aparece aqui.
      </p>

      <Etapas etapas={etapas} visitas={visitas} />

      <div className="grid gap-4 xl:grid-cols-2">
        <Origem dados={dados.origem} nivel={nivel} setNivel={setNivel} filtro={filtro} setFiltro={setFiltro} nomeDe={nomeDe} />
        <Respostas respostas={dados.respostas} />
      </div>

      {outros.length > 0 && (
        <Card className="pb-4">
          <CardHeader title="Outros eventos" hint="Ações que o quiz avisa fora das telas, como assistir ao vídeo." />
          <div className="mt-3 flex flex-wrap gap-3 px-5">
            {outros.map((o) => (
              <div key={o.name} className="rounded-xl border border-line px-4 py-2.5">
                <p className="text-xs text-muted">{rotuloEvento(o.name)}</p>
                <p className="num text-lg font-semibold text-fg">
                  {int(o.pessoas)} <span className="text-xs font-normal text-muted">{taxa(o.pessoas, visitas)} das visitas</span>
                </p>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

function Etapas({ etapas, visitas }: { etapas: QuizPasso[]; visitas: number }) {
  // a etapa onde mais gente sai (em número de pessoas) fica destacada
  const quedas = etapas.map((e, i) => (i === 0 ? 0 : Math.max(0, etapas[i - 1].pessoas - e.pessoas)));
  const pior = quedas.indexOf(Math.max(...quedas));
  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Tela por tela"
        hint="Cada pessoa conta uma vez por tela, mesmo se voltar. A barra é a parte das visitas que chegou até ali."
      />
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead className="border-y border-line bg-subtle">
            <tr>
              <Th className="w-10">#</Th>
              <Th>Tela</Th>
              <Th right>Pessoas</Th>
              <Th className="w-[34%]">Das visitas</Th>
              <Th right>Saíram aqui</Th>
            </tr>
          </thead>
          <tbody>
            {etapas.map((e, i) => {
              const prev = i > 0 ? etapas[i - 1].pessoas : null;
              const saiu = prev ? Math.max(0, prev - e.pessoas) : 0;
              const destaque = i === pior && quedas[pior] > 0;
              return (
                <tr key={e.name} className={cx("border-b border-line last:border-0", destaque && "bg-danger-soft")}>
                  <Td className="text-muted">{i + 1}</Td>
                  <Td className="font-medium text-fg">
                    {rotulo(e.name)}
                    {destaque && <span className="ml-2 text-xs font-semibold text-danger">maior saída</span>}
                  </Td>
                  <Td right>{int(e.pessoas)}</Td>
                  <Td>
                    <div className="flex items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-subtle">
                        <div className="h-full rounded-full bg-accent" style={{ width: `${visitas ? (e.pessoas / visitas) * 100 : 0}%` }} />
                      </div>
                      <span className="num w-12 text-right text-xs text-muted">{taxa(e.pessoas, visitas)}</span>
                    </div>
                  </Td>
                  <Td right className={saiu > 0 ? "text-danger" : "text-muted"}>
                    {i === 0 ? "—" : saiu > 0 ? `${int(saiu)} (${taxa(saiu, prev ?? 0)})` : "0"}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function Origem({
  dados, nivel, setNivel, filtro, setFiltro, nomeDe,
}: {
  dados: QuizOrigem[];
  nivel: Nivel;
  setNivel: (v: Nivel) => void;
  filtro: Filtro;
  setFiltro: (f: Filtro) => void;
  nomeDe: (id: string | null) => string;
}) {
  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="De onde vieram"
        hint="Clique numa linha pra ver o funil só de quem veio dali."
        right={<Segmented size="sm" value={nivel} onChange={setNivel} options={NIVEIS} />}
      />
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[560px]">
          <thead className="border-y border-line bg-subtle">
            <tr>
              <Th>{NIVEIS.find((n) => n.value === nivel)?.label}</Th>
              <Th right>Visitas</Th>
              <Th right>Leads</Th>
              <Th right>Checkout</Th>
              <Th right>Vendas</Th>
            </tr>
          </thead>
          <tbody>
            {dados.map((r) => {
              const f: Filtro = r.id ? { nivel, id: r.id } : { nivel: "sem", id: null };
              const ativo = filtro?.nivel === f.nivel && filtro?.id === f.id;
              return (
                <tr
                  key={r.id ?? "sem"}
                  onClick={() => setFiltro(ativo ? null : f)}
                  className={cx("cursor-pointer border-b border-line last:border-0 hover:bg-subtle", ativo && "bg-accent-soft")}
                >
                  <Td className="max-w-[260px] truncate font-medium text-fg" title={nomeDe(r.id)}>
                    {nomeDe(r.id)}
                  </Td>
                  <Td right>{int(r.visitas)}</Td>
                  <Td right>
                    {int(r.leads)} <span className="text-xs text-muted">{taxa(r.leads, r.visitas)}</span>
                  </Td>
                  <Td right>{int(r.checkouts)}</Td>
                  <Td right>
                    {int(r.vendas)} <span className="text-xs text-muted">{taxa(r.vendas, r.visitas)}</span>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function Respostas({ respostas }: { respostas: QuizResposta[] }) {
  const grupos = useMemo(() => {
    const m = new Map<string, QuizResposta[]>();
    respostas.forEach((r) => m.set(r.name, [...(m.get(r.name) ?? []), r]));
    return [...m.entries()];
  }, [respostas]);
  const [aberta, setAberta] = useState<string | null>(null);
  const atual = grupos.find(([k]) => k === aberta) ?? grupos[0];

  return (
    <Card className="pb-4">
      <CardHeader title="O que responderam" hint="Pergunta de várias opções: cada opção marcada conta." />
      {!atual ? (
        <p className="px-5 pt-3 text-sm text-muted">Este quiz ainda não manda as respostas.</p>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap gap-1.5 px-5">
            {grupos.map(([k]) => (
              <button
                key={k}
                type="button"
                onClick={() => setAberta(k)}
                className={cx(
                  "rounded-full border px-2.5 py-1 text-xs font-medium transition",
                  k === atual[0] ? "border-accent bg-accent-soft text-accent" : "border-line text-muted hover:text-fg",
                )}
              >
                {rotulo(k)}
              </button>
            ))}
          </div>
          <div className="mt-4 space-y-2.5 px-5">
            {(() => {
              const total = atual[1].reduce((s, r) => Math.max(s, r.pessoas), 0);
              const soma = atual[1].reduce((s, r) => s + r.pessoas, 0);
              return atual[1].map((r) => (
                <div key={r.value}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="truncate text-fg">{rotulo(r.value)}</span>
                    <span className="num shrink-0 text-xs text-muted">
                      {int(r.pessoas)} · {taxa(r.pessoas, soma)}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-subtle">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${total ? (r.pessoas / total) * 100 : 0}%` }} />
                  </div>
                </div>
              ));
            })()}
          </div>
        </>
      )}
    </Card>
  );
}
