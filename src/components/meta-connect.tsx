"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Card, CardHeader, Pill, cx } from "./ui";
import { dateTimeIn, money } from "@/lib/format";

type Account = {
  id: string;
  name: string;
  currency: string;
  timezone: string;
  tracked: boolean;
  account_status: string | null;
  last_synced_at: string | null;
};
type Status = { metaToken: boolean; secretKey: boolean; metaApiVersion: string };
type Run = { id: number; started_at: string; finished_at: string | null; ok: boolean | null; message: string | null };
type SyncResult = { account: string; ok: boolean; hours: number; spend: number; ads: number; mode?: string; error?: string; since: string; until: string };

const TZ = "America/Sao_Paulo";

export function MetaConnect() {
  const [status, setStatus] = useState<Status | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [busy, setBusy] = useState<"" | "accounts" | "sync">("");
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [results, setResults] = useState<SyncResult[] | null>(null);

  const load = useCallback(async () => {
    const supabase = createClient();
    const [st, acc, rn] = await Promise.all([
      fetch("/api/status").then((r) => (r.ok ? r.json() : null)).catch(() => null),
      supabase.from("ad_accounts").select("id,name,currency,timezone,tracked,account_status,last_synced_at").eq("platform", "meta").order("name"),
      supabase.from("sync_runs").select("id,started_at,finished_at,ok,message").eq("source", "meta").order("started_at", { ascending: false }).limit(5),
    ]);
    setStatus(st);
    setAccounts((acc.data as Account[]) ?? []);
    setRuns((rn.data as Run[]) ?? []);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function fetchAccounts() {
    setBusy("accounts");
    setMsg(null);
    const r = await fetch("/api/meta/accounts", { method: "POST" });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok || !j.ok) setMsg({ tone: "err", text: `O Meta recusou: ${j.error ?? r.status}` });
    else setMsg({ tone: "ok", text: `O token enxerga ${j.found} ${j.found === 1 ? "conta" : "contas"} de anúncio.` });
    load();
  }

  async function toggle(a: Account) {
    const supabase = createClient();
    setAccounts((xs) => xs.map((x) => (x.id === a.id ? { ...x, tracked: !a.tracked } : x)));
    const { error } = await supabase.from("ad_accounts").update({ tracked: !a.tracked }).eq("id", a.id);
    if (error) {
      setMsg({ tone: "err", text: "Não consegui salvar a escolha da conta." });
      load();
    }
  }

  async function sync(days: number) {
    setBusy("sync");
    setMsg(null);
    setResults(null);
    const r = await fetch(`/api/refresh?days=${days}`, { method: "POST" });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) setMsg({ tone: "err", text: `Falhou: ${j.error ?? r.status}` });
    else {
      setResults(j.meta ?? []);
      setMsg(j.ok ? { tone: "ok", text: "Sincronização concluída." } : { tone: "err", text: "Uma ou mais contas falharam. Veja abaixo." });
    }
    load();
  }

  const ready = status?.metaToken && status?.secretKey;
  const tracked = accounts.filter((a) => a.tracked).length;

  return (
    <Card className="mb-4">
      <CardHeader
        title="Meta Ads · gasto por anúncio e por hora"
        hint={status ? `Marketing API ${status.metaApiVersion}, só leitura (ads_read).` : "Conferindo a configuração…"}
        right={ready ? (tracked ? <Pill tone="green">Conectado · {tracked} {tracked === 1 ? "conta" : "contas"}</Pill> : <Pill tone="amber">Escolha as contas</Pill>) : <Pill tone="gray">Não conectado</Pill>}
      />
      <div className="space-y-4 px-5 pb-5 pt-3">
        <div className="flex flex-wrap gap-2 text-xs">
          <Secret name="META_ACCESS_TOKEN" ok={status?.metaToken} />
          <Secret name="SUPABASE_SECRET_KEY" ok={status?.secretKey} />
        </div>

        {!ready && status && (
          <p className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">
            Falta configurar {[!status.metaToken && "META_ACCESS_TOKEN", !status.secretKey && "SUPABASE_SECRET_KEY"].filter(Boolean).join(" e ")} na Vercel
            (Settings → Environment Variables) e publicar de novo.
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!ready || !!busy}
            onClick={fetchAccounts}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-2 text-sm font-medium hover:bg-subtle disabled:opacity-50"
          >
            <RefreshCw size={14} className={cx(busy === "accounts" && "animate-spin")} />
            Buscar contas no Meta
          </button>
          <button
            type="button"
            disabled={!ready || !tracked || !!busy}
            onClick={() => sync(3)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            <RefreshCw size={14} className={cx(busy === "sync" && "animate-spin")} />
            Sincronizar últimos 3 dias
          </button>
          <button
            type="button"
            disabled={!ready || !tracked || !!busy}
            onClick={() => sync(30)}
            className="rounded-lg border border-line bg-card px-3 py-2 text-sm font-medium hover:bg-subtle disabled:opacity-50"
          >
            Puxar últimos 30 dias
          </button>
        </div>
        {busy === "sync" && <p className="text-sm text-muted">Puxando do Meta… com muitos anúncios pode levar alguns minutos.</p>}
        {msg && <p className={cx("text-sm", msg.tone === "ok" ? "text-success" : "text-danger")}>{msg.text}</p>}

        {results && results.length > 0 && (
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full text-sm">
              <thead className="bg-subtle text-left text-[11px] uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-3 py-2">Conta</th>
                  <th className="px-3 py-2">Período</th>
                  <th className="px-3 py-2 text-right">Anúncios</th>
                  <th className="px-3 py-2 text-right">Horas com gasto</th>
                  <th className="px-3 py-2 text-right">Gasto</th>
                  <th className="px-3 py-2">Resultado</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r) => {
                  const a = accounts.find((x) => x.id === r.account);
                  return (
                    <tr key={r.account} className="border-t border-line">
                      <td className="px-3 py-2">{a?.name ?? r.account}</td>
                      <td className="px-3 py-2 text-muted">{r.since} a {r.until}</td>
                      <td className="num px-3 py-2 text-right">{r.ads}</td>
                      <td className="num px-3 py-2 text-right">{r.hours}</td>
                      <td className="num px-3 py-2 text-right">{money(r.spend, (a?.currency === "USD" ? "USD" : "BRL"))}</td>
                      <td className="px-3 py-2">{r.ok ? <Pill tone="green">ok{r.mode === "async" ? " (assíncrono)" : ""}</Pill> : <span className="text-danger">{r.error}</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {accounts.length > 0 && (
          <div>
            <p className="mb-2 text-sm font-medium text-fg">Quais contas o painel acompanha</p>
            <div className="divide-y divide-line rounded-lg border border-line">
              {accounts.map((a) => (
                <label key={a.id} className="flex cursor-pointer flex-wrap items-center gap-3 px-3 py-2.5 hover:bg-subtle">
                  <input type="checkbox" checked={a.tracked} onChange={() => toggle(a)} className="h-4 w-4" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-fg">{a.name}</p>
                    <p className="text-xs text-muted">
                      {a.id} · {a.currency} · fuso {a.timezone}
                      {a.account_status && a.account_status !== "ativa" && <span className="text-danger"> · {a.account_status}</span>}
                    </p>
                  </div>
                  <span className="text-xs text-muted">
                    {a.last_synced_at ? `sincronizada ${dateTimeIn(new Date(a.last_synced_at).getTime(), TZ)}` : "nunca sincronizada"}
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}

        {runs.length > 0 && (
          <div>
            <p className="mb-1.5 text-sm font-medium text-fg">Últimas sincronizações</p>
            <ul className="space-y-1 text-xs text-muted">
              {runs.map((r) => (
                <li key={r.id} className="flex gap-2">
                  <span className="shrink-0">{dateTimeIn(new Date(r.started_at).getTime(), TZ)}</span>
                  {r.ok === null ? <span>em andamento…</span> : r.ok ? <span className="text-success">ok</span> : <span className="text-danger">erro</span>}
                  <span className="truncate" title={r.message ?? ""}>{r.message}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Card>
  );
}

function Secret({ name, ok, hint }: { name: string; ok: boolean | undefined; hint?: string }) {
  return (
    <span
      title={hint}
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono",
        ok ? "border-success/30 bg-success-soft text-success" : "border-line bg-subtle text-muted",
      )}
    >
      {ok ? "✓" : "○"} {name}
    </span>
  );
}
