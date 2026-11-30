"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Check, Copy, RefreshCw } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Card, CardHeader, Pill, cx } from "./ui";
import { dateTimeIn } from "@/lib/format";

type Status = { secretKey: boolean; hotmartHottok: boolean; cartpandaKey: boolean };
type Ev = { id: number; gateway: string; event_type: string; transaction_id: string | null; received_at: string; processed_at: string | null; error: string | null };

const TZ = "America/Sao_Paulo";

function CopyBox({ value }: { value: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="flex items-start gap-2">
      <pre className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-lg border border-line bg-subtle px-3 py-2 font-mono text-xs text-fg">{value}</pre>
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

export function WebhookConnect() {
  const origin = useSyncExternalStore(() => () => {}, () => window.location.origin, () => "");
  const [status, setStatus] = useState<Status | null>(null);
  const [events, setEvents] = useState<Ev[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const supabase = createClient();
    const [st, ev] = await Promise.all([
      fetch("/api/status").then((r) => (r.ok ? r.json() : null)).catch(() => null),
      supabase
        .from("webhook_events")
        .select("id,gateway,event_type,transaction_id,received_at,processed_at,error")
        .order("received_at", { ascending: false })
        .limit(15),
    ]);
    setStatus(st);
    setEvents((ev.data as Ev[]) ?? []);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const hotmartLast = events.find((e) => e.gateway === "hotmart");
  const cartpandaLast = events.find((e) => e.gateway === "cartpanda");
  const errors = events.filter((e) => e.error || !e.processed_at).length;

  async function reprocess() {
    setBusy(true);
    setMsg(null);
    const r = await fetch("/api/webhook-events/reprocess", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    setMsg(r.ok ? `${j.processed} evento(s) reprocessado(s).` : `Falhou: ${j.error ?? r.status}`);
    load();
  }

  return (
    <Card className="mb-4">
      <CardHeader
        title="Webhooks · vendas do gateway"
        hint="Endereços no domínio de produção. As vendas chegam na hora, sem sincronização."
        right={
          <button type="button" onClick={load} className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-xs hover:bg-subtle">
            <RefreshCw size={12} /> Atualizar
          </button>
        }
      />
      <div className="grid gap-5 px-5 pb-5 pt-3 lg:grid-cols-2">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-fg">Hotmart · Webhook 2.0.0</p>
            {status?.hotmartHottok ? (
              hotmartLast ? <Pill tone="green">Recebendo</Pill> : <Pill tone="amber">Esperando o 1º evento</Pill>
            ) : (
              <Pill tone="gray">Falta HOTMART_HOTTOK</Pill>
            )}
          </div>
          <CopyBox value={`${origin}/api/webhooks/hotmart`} />
          <p className="text-xs text-muted">Validação: o hottok da sua conta Hotmart, que chega no cabeçalho de cada evento.</p>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-fg">Cartpanda · Webhook</p>
            {status?.cartpandaKey ? (
              cartpandaLast ? <Pill tone="green">Recebendo</Pill> : <Pill tone="amber">Esperando o 1º evento</Pill>
            ) : (
              <Pill tone="gray">Falta CARTPANDA_WEBHOOK_KEY</Pill>
            )}
          </div>
          <CopyBox value={`${origin}/api/webhooks/cartpanda?key=SUA_CHAVE`} />
          <p className="text-xs text-muted">
            A Cartpanda não assina os webhooks, então o endereço leva uma chave. Troque <code className="font-mono">SUA_CHAVE</code> pelo mesmo
            valor que você colou em CARTPANDA_WEBHOOK_KEY na Vercel. O painel nunca mostra essa chave.
          </p>
        </div>

        <div className="lg:col-span-2">
          <div className="mb-1.5 flex items-center justify-between">
            <p className="text-sm font-medium text-fg">Últimos eventos recebidos</p>
            {errors > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={reprocess}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1 text-xs hover:bg-subtle disabled:opacity-50"
              >
                <RefreshCw size={12} className={cx(busy && "animate-spin")} /> Reprocessar pendentes
              </button>
            )}
          </div>
          {msg && <p className="mb-1.5 text-xs text-muted">{msg}</p>}
          {events.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-sm text-muted">Nenhum evento recebido ainda.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full text-sm">
                <thead className="bg-subtle text-left text-[11px] uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-3 py-2">Quando</th>
                    <th className="px-3 py-2">Gateway</th>
                    <th className="px-3 py-2">Evento</th>
                    <th className="px-3 py-2">Transação</th>
                    <th className="px-3 py-2">Resultado</th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((e) => (
                    <tr key={e.id} className="border-t border-line">
                      <td className="whitespace-nowrap px-3 py-2 text-muted">{dateTimeIn(new Date(e.received_at).getTime(), TZ)}</td>
                      <td className="px-3 py-2 capitalize">{e.gateway}</td>
                      <td className="px-3 py-2 font-mono text-xs">{e.event_type}</td>
                      <td className="px-3 py-2 font-mono text-xs">{e.transaction_id ?? "—"}</td>
                      <td className="px-3 py-2">
                        {e.error ? (
                          <span className="text-xs text-danger" title={e.error}>
                            erro: {e.error.slice(0, 60)}
                          </span>
                        ) : e.processed_at ? (
                          <Pill tone="green">gravado</Pill>
                        ) : (
                          <Pill tone="gray">pendente</Pill>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
