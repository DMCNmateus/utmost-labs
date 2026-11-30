"use client";

import { DEFAULT_RULES, useAppState } from "@/components/app-state";
import { Card, CardHeader, PageTitle, Segmented, cx } from "@/components/ui";
import { ruleSentence } from "@/lib/creative-hub";
import type { Rule, RuleMetric } from "@/lib/types";

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={cx("relative h-5 w-9 shrink-0 rounded-full transition", on ? "bg-accent" : "bg-line")}
    >
      <span className={cx("absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition", on ? "left-[18px]" : "left-0.5")} />
    </button>
  );
}

function Num({ value, onChange, step = 1, suffix }: { value: number; onChange: (v: number) => void; step?: number; suffix?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <input
        type="number"
        min={0}
        step={step}
        value={value}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v) && v >= 0) onChange(v);
        }}
        className="num h-9 w-24 rounded-lg border border-line bg-card px-2 text-sm font-semibold text-fg outline-none focus:border-accent"
      />
      {suffix && <span className="text-sm text-muted">{suffix}</span>}
    </span>
  );
}

function RuleCard({ title, kind, rule, onChange }: { title: string; kind: "validado" | "campeão"; rule: Rule; onChange: (r: Rule) => void }) {
  return (
    <Card>
      <CardHeader title={title} />
      <div className="space-y-4 px-5 pb-5 pt-4">
        <div className="flex items-center gap-3">
          <Toggle on={rule.salesOn} onChange={(v) => onChange({ ...rule, salesOn: v })} label="Ligar condição de vendas" />
          <span className={cx("w-28 text-sm", rule.salesOn ? "text-fg" : "text-muted")}>Vendas mínimas</span>
          <Num value={rule.minSales} onChange={(v) => onChange({ ...rule, minSales: Math.round(v) })} suffix="vendas ou mais" />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Toggle on={rule.metricOn} onChange={(v) => onChange({ ...rule, metricOn: v })} label="Ligar condição de retorno" />
          <span className={cx("w-28 text-sm", rule.metricOn ? "text-fg" : "text-muted")}>Retorno mínimo</span>
          <Segmented<RuleMetric>
            size="sm"
            value={rule.metric}
            onChange={(v) => onChange({ ...rule, metric: v })}
            options={[
              { value: "roas", label: "ROAS" },
              { value: "roi", label: "ROI" },
            ]}
          />
          <Num value={rule.minValue} step={0.1} onChange={(v) => onChange({ ...rule, minValue: v })} suffix="x ou mais" />
        </div>
        <p className="rounded-lg bg-subtle px-3 py-2.5 text-sm text-fg">{ruleSentence(kind, rule)}</p>
      </div>
    </Card>
  );
}

export default function RegrasPage() {
  const { rules, setRules, saveState } = useAppState();
  return (
    <>
      <PageTitle
        title="Regras"
        subtitle="A régua vale pra todo o Creative Hub. Mudou aqui, as telas recalculam na hora."
        right={
          <button type="button" onClick={() => setRules(DEFAULT_RULES)} className="rounded-lg border border-line bg-card px-3 py-2 text-sm hover:bg-subtle">
            Voltar ao padrão
          </button>
        }
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <RuleCard title="Criativo validado" kind="validado" rule={rules.validated} onChange={(r) => setRules({ ...rules, validated: r })} />
        <RuleCard title="Criativo campeão" kind="campeão" rule={rules.champion} onChange={(r) => setRules({ ...rules, champion: r })} />
        <Card>
          <CardHeader title="Criativo testado" hint="Criativo sem gasto não entra na conta da assertividade." />
          <div className="space-y-3 px-5 pb-5 pt-4">
            <div className="flex items-center gap-3">
              <span className="w-28 text-sm text-fg">Gasto mínimo</span>
              <Num value={rules.minSpend} step={1} onChange={(v) => setRules({ ...rules, minSpend: v })} suffix="R$" />
            </div>
            <p className="rounded-lg bg-subtle px-3 py-2.5 text-sm text-fg">
              Um criativo conta como testado quando gastou {rules.minSpend > 0.01 ? `R$ ${rules.minSpend.toFixed(2).replace(".", ",")} ou mais` : "qualquer valor acima de zero"}.
            </p>
          </div>
        </Card>
        <Card>
          <CardHeader title="Leva finalizada" hint="Enquanto não finaliza, a leva aparece hachurada com o selo &quot;em teste&quot;." />
          <div className="space-y-3 px-5 pb-5 pt-4">
            <div className="flex items-center gap-3">
              <span className="w-28 text-sm text-fg">Tempo de teste</span>
              <Num value={rules.testDays} onChange={(v) => setRules({ ...rules, testDays: Math.max(1, Math.round(v)) })} suffix="dias" />
            </div>
            <p className="rounded-lg bg-subtle px-3 py-2.5 text-sm text-fg">
              Uma leva é finalizada quando todos os criativos dela já rodaram {rules.testDays} dias desde o primeiro gasto, ou quando você
              marca na mão (botão dentro da leva). Criativo que passou do tempo sem bater a régua vira reprovado.
            </p>
          </div>
        </Card>
      </div>
      <p className="mt-4 text-xs text-muted">
        A régua fica salva no banco e vale em qualquer aparelho.{" "}
        {saveState === "loading" && "Carregando…"}
        {saveState === "saving" && "Salvando…"}
        {saveState === "saved" && "Salvo."}
        {saveState === "error" && <span className="text-danger">Não consegui falar com o banco: a mudança não foi salva.</span>}
      </p>
    </>
  );
}
