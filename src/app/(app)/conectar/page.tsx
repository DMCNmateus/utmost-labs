"use client";

import { useState, useSyncExternalStore } from "react";
import { Check, Copy } from "lucide-react";
import { Card, CardHeader, PageTitle, Pill } from "@/components/ui";
import { MetaConnect } from "@/components/meta-connect";
import { WebhookConnect } from "@/components/webhook-connect";
import { ProductsCard } from "@/components/products-card";

function CopyBox({ value, multiline = false }: { value: string; multiline?: boolean }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="flex items-start gap-2">
      <pre
        className={`min-w-0 flex-1 overflow-x-auto rounded-lg border border-line bg-subtle px-3 py-2 font-mono text-xs text-fg ${multiline ? "whitespace-pre" : "whitespace-nowrap"}`}
      >
        {value}
      </pre>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setOk(true);
            setTimeout(() => setOk(false), 1500);
          } catch {}
        }}
        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line bg-card px-2.5 py-2 text-xs font-medium hover:bg-subtle"
      >
        {ok ? <Check size={13} className="text-success" /> : <Copy size={13} />}
        {ok ? "Copiado" : "Copiar"}
      </button>
    </div>
  );
}

const CONNECTIONS = [
  { name: "Cotação do dólar", what: "PTAX diária do Banco Central", step: "a cada 15 min" },
  { name: "Sincronização automática", what: "Supabase pg_cron chamando o painel", step: "a cada 15 min" },
];

const META_PARAMS =
  "utm_source=fb&utm_campaign={{campaign.id}}&utm_medium={{adset.id}}&utm_content={{ad.id}}&utm_term={{placement}}";

export default function ConectarPage() {
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "https://SEU-DOMINIO",
  );

  return (
    <>
      <PageTitle title="Conectar" subtitle="O status de cada conexão e o que copiar pra cada plataforma." />

      <MetaConnect />
      <WebhookConnect />
      <ProductsCard />
      <Card className="mb-4">
        <CardHeader title="Outras conexões" hint="Cotação e sincronização automática rodam sozinhas a cada 15 minutos." />
        <div className="divide-y divide-line px-5 pb-2 pt-2">
          {CONNECTIONS.map((c) => (
            <div key={c.name} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div>
                <p className="text-sm font-medium text-fg">{c.name}</p>
                <p className="text-xs text-muted">{c.what}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted">{c.step}</span>
                <Pill tone="green">Ativo</Pill>
              </div>
            </div>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-2 py-3">
            <div>
              <p className="text-sm font-medium text-fg">TikTok Ads</p>
              <p className="text-xs text-muted">Você não usa TikTok agora. Dá pra ligar depois.</p>
            </div>
            <Pill tone="gray">Não usado</Pill>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="lg:col-span-2">
          <CardHeader title="Parâmetros de URL" hint="Usam os IDs, não os nomes: o nome muda e se repete, o ID não." />
          <div className="space-y-4 px-5 pb-5 pt-3">
            <div>
              <p className="mb-1.5 text-xs font-medium text-muted">Meta · campo &quot;Parâmetros de URL&quot; do anúncio</p>
              <CopyBox value={META_PARAMS} />
            </div>
            <p className="text-xs text-muted">
              Conferido na especificação de parâmetros dinâmicos do Meta. Cole no campo <strong>Parâmetros de URL</strong> (seção Rastreamento) de
              cada anúncio. Mudar parâmetro de anúncio já publicado pode reabrir a fase de aprendizado: em anúncio rodando bem, prefira aplicar
              nos próximos.
            </p>
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="Script de rastreio" hint="Vai no <head> de todas as páginas do funil, antes de qualquer outro script." />
          <div className="space-y-3 px-5 pb-5 pt-3">
            <CopyBox value={`<script src="${origin}/t.js"></script>`} />
            <p className="text-xs text-muted">
              Guarda a origem por 30 dias (cookie e armazenamento do navegador) e passa pros links de checkout: na Hotmart vai nos UTMs e no{" "}
              <code className="font-mono">sck</code>/<code className="font-mono">src</code> como <code className="font-mono">fb-ID_DO_ANÚNCIO</code>{" "}
              (cabe no limite de 30 caracteres); na Cartpanda vai nos UTMs. Pega também os botões que aparecem depois, como o da VSL.
            </p>
            <p className="text-xs text-muted">
              Se o funil passar por outro domínio seu (ex.: quiz em outro site), avise o script:{" "}
              <code className="font-mono">{`<script src="${origin}/t.js" data-domains="quiz.seusite.com"></script>`}</code>
            </p>
          </div>
        </Card>
      </div>
    </>
  );
}
