"use client";

import { RefreshCw } from "lucide-react";
import { useAppState } from "./app-state";
import { Segmented, Select, cx } from "./ui";
import { TIMEZONES, utcOffsetLabel, type PeriodPreset } from "@/lib/time";
import { dateBR, timeIn } from "@/lib/format";
import { fxFor } from "@/lib/metrics";

export function FiltersBar({ showAccount = true, showOffer = true }: { showAccount?: boolean; showOffer?: boolean }) {
  const s = useAppState();
  const { ds, period, setPeriod, resolved, settings, setSettings } = s;
  const accounts = ds?.accounts.filter((a) => a.platform === s.platform) ?? [];
  return (
    <div className="mb-4 flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-card p-3">
      <div className="flex flex-col gap-1">
        <span className="text-[11px] font-medium uppercase tracking-wide text-muted">Período</span>
        <Segmented<PeriodPreset>
          value={period.preset}
          onChange={(v) =>
            setPeriod(
              v === "custom"
                ? { preset: v, start: period.start || resolved.start, end: period.end || resolved.end }
                : { ...period, preset: v },
            )
          }
          options={[
            { value: "today", label: "Hoje" },
            { value: "yesterday", label: "Ontem" },
            { value: "7d", label: "7 dias" },
            { value: "30d", label: "30 dias" },
            { value: "custom", label: "Personalizado" },
          ]}
        />
      </div>
      {period.preset === "custom" && (
        <div className="flex items-end gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted">De</span>
            <input
              type="date"
              value={period.start}
              onChange={(e) => setPeriod({ ...period, start: e.target.value })}
              className="h-9 rounded-lg border border-line bg-card px-2 text-sm text-fg"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted">Até</span>
            <input
              type="date"
              value={period.end}
              onChange={(e) => setPeriod({ ...period, end: e.target.value })}
              className="h-9 rounded-lg border border-line bg-card px-2 text-sm text-fg"
            />
          </label>
        </div>
      )}
      {showAccount && (
        <Select
          label="Conta de anúncio"
          value={s.accountId}
          onChange={s.setAccountId}
          options={[{ value: "all", label: "Todas as contas" }, ...accounts.map((a) => ({ value: a.id, label: a.name }))]}
        />
      )}
      {showOffer && (
        <Select
          label="Oferta"
          value={s.offerId}
          onChange={s.setOfferId}
          options={[{ value: "all", label: "Todas as ofertas" }, ...(ds?.offers ?? []).map((o) => ({ value: o.id, label: o.name }))]}
        />
      )}
      <Select
        label="Fuso horário"
        value={settings.timezone}
        onChange={(v) => setSettings({ ...settings, timezone: v })}
        options={TIMEZONES.map((t) => ({ value: t.id, label: `${t.label} (${utcOffsetLabel(t.id)})` }))}
      />
      <Select
        label="Moeda"
        value={settings.currency}
        onChange={(v) => setSettings({ ...settings, currency: v })}
        options={[
          { value: "BRL", label: "Real (R$)" },
          { value: "USD", label: "Dólar (US$)" },
        ]}
      />
    </div>
  );
}

/** Linha com o fuso do recorte, a cotação usada e a última sincronização. */
export function SyncLine() {
  const { ds, settings, resolved, refresh, refreshing } = useAppState();
  if (!ds) return null;
  const rate = fxFor(ds, resolved.end);
  const range = resolved.start === resolved.end ? dateBR(resolved.start) : `${dateBR(resolved.start)} a ${dateBR(resolved.end)}`;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
      <span>
        Dia recortado em <strong className="text-fg">{settings.timezone}</strong> ({utcOffsetLabel(settings.timezone)}) · {range}
      </span>
      <span>
        Cotação USD→BRL:{" "}
        <strong className="text-fg">{rate ? rate.toFixed(4).replace(".", ",") : "sem dados"}</strong> (PTAX {dateBR(resolved.end)})
      </span>
      <span>
        Última sincronização:{" "}
        <strong className={ds.syncProblem ? "text-danger" : "text-fg"}>{ds.lastSyncAt ? timeIn(ds.lastSyncAt, settings.timezone) : "sem dados"}</strong>
      </span>
      {ds.syncProblem && (
        <span className="basis-full rounded-lg bg-danger-soft px-3 py-2 text-danger">
          O Meta está recusando a sincronização desde {timeIn(ds.syncProblem.since, settings.timezone)}: o gasto e as métricas do Meta estão parados no
          último horário acima. Motivo: {ds.syncProblem.message.replace(/^act_\d+:\s*erro:\s*/, "")}
        </span>
      )}
      <button
        type="button"
        onClick={refresh}
        disabled={refreshing}
        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-card px-2.5 py-1 font-medium text-fg hover:bg-subtle disabled:opacity-60"
      >
        <RefreshCw size={12} className={cx(refreshing && "animate-spin")} />
        {refreshing ? "Atualizando…" : "Atualizar"}
      </button>
    </div>
  );
}
