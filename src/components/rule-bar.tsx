"use client";

import Link from "next/link";
import { useAppState } from "./app-state";
import type { Rule } from "@/lib/types";

function NumIn({ value, onChange, step = 1, width = "w-14" }: { value: number; onChange: (v: number) => void; step?: number; width?: string }) {
  return (
    <input
      type="number"
      min={0}
      step={step}
      value={value}
      onChange={(e) => {
        const v = Number(e.target.value.replace(",", "."));
        if (Number.isFinite(v) && v >= 0) onChange(v);
      }}
      className={`num ${width} rounded-md border border-line bg-card px-1.5 py-0.5 text-center text-sm font-semibold text-fg outline-none focus:border-accent`}
    />
  );
}

function RuleInline({ label, rule, onChange }: { label: string; rule: Rule; onChange: (r: Rule) => void }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <strong className="text-fg">{label} =</strong>
      {rule.salesOn && (
        <>
          <NumIn value={rule.minSales} onChange={(v) => onChange({ ...rule, minSales: Math.round(v) })} />
          <span>vendas+</span>
        </>
      )}
      {rule.salesOn && rule.metricOn && <span>e</span>}
      {rule.metricOn && (
        <>
          <span>{rule.metric.toUpperCase()}</span>
          <NumIn value={rule.minValue} step={0.1} onChange={(v) => onChange({ ...rule, minValue: v })} />
          <span>x+</span>
        </>
      )}
      {!rule.salesOn && !rule.metricOn && <span className="text-danger">sem condição ligada</span>}
    </span>
  );
}

/** A régua editável ali mesmo: mudou um número, tudo recalcula na hora. */
export function RuleBar() {
  const { rules, setRules } = useAppState();
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-line bg-card px-4 py-2.5 text-sm text-muted">
      <RuleInline label="Validado" rule={rules.validated} onChange={(r) => setRules({ ...rules, validated: r })} />
      <RuleInline label="Campeão" rule={rules.champion} onChange={(r) => setRules({ ...rules, champion: r })} />
      <Link href="/criativos/regras" className="ml-auto text-sm font-medium text-accent hover:underline">
        alterar regra
      </Link>
    </div>
  );
}
