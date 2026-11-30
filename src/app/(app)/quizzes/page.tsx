"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { useAppState } from "@/components/app-state";
import { FiltersBar } from "@/components/filters";
import { Card, Loading, PageTitle } from "@/components/ui";
import { dateTimeIn, int, pct } from "@/lib/format";
import { loadResumo, rotulo, type QuizResumo } from "@/lib/quizzes";

export default function QuizzesPage() {
  const { resolved, settings } = useAppState();
  const [rows, setRows] = useState<QuizResumo[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    loadResumo(resolved.start, resolved.end, settings.timezone)
      .then((r) => {
        if (!vivo) return;
        setRows(r);
        setErro(null);
      })
      .catch((e: Error) => vivo && setErro(e.message));
    return () => {
      vivo = false;
    };
  }, [resolved.start, resolved.end, settings.timezone]);

  return (
    <>
      <PageTitle title="Quizzes" subtitle="Quantas pessoas passam por cada quiz, onde elas saem e quantas compram." />
      <FiltersBar showAccount={false} showOffer={false} />
      {erro ? (
        <Card className="p-5 text-sm text-danger">Não consegui ler os quizzes: {erro}</Card>
      ) : !rows ? (
        <Loading />
      ) : rows.length === 0 ? (
        <ComoConectar />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((q) => (
            <QuizCard key={q.quiz} q={q} tz={settings.timezone} />
          ))}
        </div>
      )}
      {rows && rows.length > 0 && (
        <details className="mt-6 rounded-2xl border border-line bg-card p-4 text-sm">
          <summary className="cursor-pointer font-medium text-fg">Como conectar outro quiz</summary>
          <div className="mt-3">
            <Instrucoes />
          </div>
        </details>
      )}
    </>
  );
}

function QuizCard({ q, tz }: { q: QuizResumo; tz: string }) {
  const taxa = (a: number, b: number) => (b > 0 ? pct(a / b, a / b < 0.1 ? 1 : 0) : "—");
  const linhas = [
    { k: "Visitas", v: q.visitas, t: null },
    { k: "Deixaram o contato", v: q.leads, t: taxa(q.leads, q.visitas) },
    { k: "Clicaram para comprar", v: q.checkouts, t: taxa(q.checkouts, q.visitas) },
    { k: "Compraram", v: q.vendas, t: taxa(q.vendas, q.visitas) },
  ];
  return (
    <Link href={`/quizzes/${encodeURIComponent(q.quiz)}`} className="group">
      <Card className="h-full p-5 transition group-hover:border-accent">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-base font-semibold text-fg">{rotulo(q.quiz)}</p>
            <p className="truncate text-xs text-muted">{q.host ?? q.quiz}</p>
          </div>
          <ChevronRight size={18} className="mt-0.5 shrink-0 text-muted transition group-hover:text-accent" />
        </div>
        <dl className="mt-4 space-y-2">
          {linhas.map((l) => (
            <div key={l.k} className="flex items-baseline justify-between gap-3 text-sm">
              <dt className="text-muted">{l.k}</dt>
              <dd className="num font-semibold text-fg">
                {int(l.v)}
                {l.t && <span className="ml-2 text-xs font-normal text-muted">{l.t}</span>}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 border-t border-line pt-3 text-xs text-muted">
          Conversão de ponta a ponta: <strong className="text-fg">{taxa(q.vendas, q.visitas)}</strong>
          {q.ultimo && <> · último acesso {dateTimeIn(Date.parse(q.ultimo), tz)}</>}
        </p>
      </Card>
    </Link>
  );
}

function ComoConectar() {
  return (
    <Card className="p-6 text-sm">
      <p className="text-base font-semibold text-fg">Nenhum quiz com acesso nesse período</p>
      <p className="mt-1 text-muted">
        Quando um quiz conectado receber a primeira visita, ele aparece aqui sozinho. Se já tem quiz no ar, troque o período lá em cima.
      </p>
      <div className="mt-4">
        <Instrucoes />
      </div>
    </Card>
  );
}

function Instrucoes() {
  return (
    <div className="space-y-3 text-muted">
      <p>
        1. O quiz precisa ter o script de rastreio no <code>&lt;head&gt;</code> (o mesmo das páginas de venda, em Conectar).
      </p>
      <p>2. Em cada tela do quiz, avise qual tela a pessoa viu. O número é a posição da tela, pra ordenar o funil:</p>
      <pre className="overflow-x-auto rounded-lg bg-subtle p-3 text-xs text-fg">{`utmLabs.etapa("nome-do-quiz", "nome-da-tela", 3)
utmLabs.resposta("nome-do-quiz", "area", "vendas")
utmLabs.evento("nome-do-quiz", "lead", { email: "pessoa@email.com" })
utmLabs.evento("nome-do-quiz", "checkout")`}</pre>
      <p>
        3. O nome do quiz vira o cartão desta aba. Use letras minúsculas, números e hífen. Os links de checkout da página ganham um código da
        pessoa no utm_term, pra ligar a venda ao quiz. O e-mail é opcional e não fica guardado: vira um código, usado só pra achar a venda do
        mesmo e-mail.
      </p>
    </div>
  );
}
