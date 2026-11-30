"use client";

import { useState } from "react";
import { AlertTriangle, Loader2, X } from "lucide-react";
import { cx } from "./ui";
import { money } from "@/lib/format";
import type { Currency, EntityStatus } from "@/lib/types";

export type ToggleTarget = {
  level: "campaign" | "adset" | "ad";
  id: string;
  name: string;
  status: EntityStatus;
  dailyBudget: number | null;
  childAds: number;
  spendInPeriod: number | null;
};

const LEVEL = { campaign: "a campanha", adset: "o conjunto", ad: "o anúncio" } as const;

/** Interruptor: só mostra; quem pede a confirmação e executa é o ConfirmToggle. */
export function StatusSwitch({ status, disabled, title, onClick }: { status: EntityStatus; disabled?: boolean; title?: string; onClick: () => void }) {
  const on = status === "ACTIVE";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      title={title ?? (on ? "Ativo · clique pra pausar" : "Pausado · clique pra ativar")}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cx(
        "inline-flex items-center gap-2 rounded-full py-0.5 pl-0.5 pr-2.5 text-xs font-medium transition",
        on ? "bg-success-soft text-success" : "bg-subtle text-muted ring-1 ring-line",
        disabled ? "cursor-not-allowed opacity-60" : "hover:opacity-90",
      )}
    >
      <span className={cx("relative h-4 w-7 rounded-full transition", on ? "bg-success" : "bg-line")}>
        <span className={cx("absolute top-0.5 h-3 w-3 rounded-full bg-white shadow transition", on ? "left-[14px]" : "left-0.5")} />
      </span>
      {on ? "Ativo" : "Pausado"}
    </button>
  );
}

export function ConfirmToggle({
  target, cur, onClose, onDone,
}: {
  target: ToggleTarget;
  cur: Currency;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const next = target.status === "ACTIVE" ? "PAUSED" : "ACTIVE";
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setErr(null);
    let r: Response;
    try {
      r = await fetch("/api/meta/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ level: target.level, id: target.id, status: next, confirm: true }),
        signal: AbortSignal.timeout(45_000),
      });
    } catch {
      setBusy(false);
      return setErr("Demorou demais pra responder. Confira no histórico, embaixo da tabela, se a mudança foi feita antes de tentar de novo.");
    }
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.status === 401) return setErr("Sua sessão expirou. Recarregue a página e entre de novo.");
    if (!r.ok || !j.ok) return setErr(j.error ?? "O Meta não confirmou a mudança.");
    onDone(`${target.name}: ${next === "ACTIVE" ? "ativado" : "pausado"} no Meta (confirmado).`);
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 px-4 backdrop-blur-sm" onClick={busy ? undefined : onClose}>
      <div className="glass w-full max-w-md rounded-3xl bg-card p-5" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 className="text-base font-semibold text-fg">
            {next === "PAUSED" ? "Pausar" : "Ativar"} {LEVEL[target.level]}?
          </h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Fechar" className="rounded-full p-1 hover:bg-subtle">
            <X size={16} />
          </button>
        </div>
        <p className="mb-3 break-words text-sm font-medium text-fg">{target.name}</p>
        <dl className="space-y-1.5 rounded-xl bg-subtle px-4 py-3 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-muted">Status</dt>
            <dd className="text-fg">
              {target.status === "ACTIVE" ? "Ativo" : "Pausado"} → <strong>{next === "ACTIVE" ? "Ativo" : "Pausado"}</strong>
            </dd>
          </div>
          {target.dailyBudget !== null && (
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Orçamento por dia</dt>
              <dd className="text-fg">
                {money(target.dailyBudget, "BRL")} {next === "PAUSED" ? "deixa de ser gasto" : "volta a ser gasto"}
              </dd>
            </div>
          )}
          {target.level !== "ad" && (
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Anúncios afetados</dt>
              <dd className="text-fg">{target.childAds}</dd>
            </div>
          )}
          <div className="flex justify-between gap-3">
            <dt className="text-muted">Gasto no período filtrado</dt>
            <dd className="text-fg">{target.spendInPeriod !== null ? money(target.spendInPeriod, cur) : "sem dados"}</dd>
          </div>
        </dl>
        {next === "ACTIVE" && (
          <p className="mt-3 flex items-start gap-1.5 text-xs text-warning">
            <AlertTriangle size={13} className="mt-0.5 shrink-0" />
            Ativar volta a gastar dinheiro. Se o nível de cima (campanha ou conjunto) estiver pausado, o Meta continua sem entregar.
          </p>
        )}
        {err && <p className="mt-3 text-sm text-danger">Não mudou: {err}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className="rounded-full border border-line px-4 py-2 text-sm hover:bg-subtle">
            Cancelar
          </button>
          <button
            type="button"
            onClick={run}
            disabled={busy}
            className={cx("inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold text-white", next === "PAUSED" ? "bg-danger" : "bg-accent")}
          >
            {busy && <Loader2 size={14} className="animate-spin" />}
            {busy ? "Falando com o Meta…" : `Confirmar: ${next === "PAUSED" ? "pausar" : "ativar"}`}
          </button>
        </div>
      </div>
    </div>
  );
}
