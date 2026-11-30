"use client";

import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { pct } from "@/lib/format";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cx("glass rounded-2xl", className)}>{children}</div>;
}

export function CardHeader({ title, hint, right }: { title: string; hint?: string; right?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2 px-5 pt-4">
      <div>
        <h2 className="text-sm font-semibold text-fg">{title}</h2>
        {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
      </div>
      {right}
    </div>
  );
}

export function SampleBadge() {
  return (
    <span className="rounded-full bg-warning-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-warning">
      exemplo
    </span>
  );
}

export function SampleBanner() {
  return (
    <div className="mb-4 flex items-center gap-2 rounded-xl border border-warning/30 bg-warning-soft px-4 py-2.5 text-sm text-warning">
      <SampleBadge />
      <span>
        Dados de <strong>exemplo</strong>, inventados pra mostrar o painel. Nenhum número aqui é seu ainda.
      </span>
    </div>
  );
}

export function PageTitle({ title, subtitle, right }: { title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-fg">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

export function Delta({ value, invert = false }: { value: number | null; invert?: boolean }) {
  if (value === null) return <span className="text-xs text-muted">sem comparação</span>;
  const up = value >= 0;
  const good = invert ? !up : up;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cx("inline-flex items-center gap-0.5 text-xs font-medium", good ? "text-success" : "text-danger")}>
      <Icon size={13} />
      {pct(Math.abs(value), 1)}
    </span>
  );
}

export function Kpi({
  label, value, delta, invert, sub, tone,
}: {
  label: string;
  value: string;
  delta?: number | null;
  invert?: boolean;
  sub?: React.ReactNode;
  tone?: "pos" | "neg";
}) {
  const empty = value === "sem dados";
  return (
    <Card className="p-4">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p
        className={cx(
          "num mt-1.5 break-words text-xl font-semibold leading-tight tracking-tight xl:text-2xl",
          empty ? "text-muted" : tone === "neg" ? "text-danger" : tone === "pos" ? "text-success" : "text-fg",
        )}
        title={value}
      >
        {value}
      </p>
      <div className="mt-1 flex items-center gap-2">
        {delta !== undefined && <Delta value={delta} invert={invert} />}
        {sub && <span className="text-xs text-muted">{sub}</span>}
      </div>
    </Card>
  );
}

export function Select<T extends string>({
  value, onChange, options, label, className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  label: string;
  className?: string;
}) {
  return (
    <label className={cx("flex flex-col gap-1", className)}>
      <span className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="h-9 rounded-lg border border-line bg-card px-2.5 text-sm text-fg outline-none focus:border-accent"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Segmented<T extends string>({
  value, onChange, options, size = "md",
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; disabled?: boolean }[];
  size?: "sm" | "md";
}) {
  return (
    <div className="inline-flex max-w-full overflow-x-auto rounded-lg border border-line bg-subtle p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={cx(
            "shrink-0 whitespace-nowrap rounded-md font-medium transition",
            size === "sm" ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-sm",
            value === o.value ? "bg-card text-fg shadow-sm" : "text-muted hover:text-fg",
            o.disabled && "cursor-not-allowed opacity-50",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Pill({ tone, children }: { tone: "green" | "blue" | "gray" | "red" | "amber" | "violet"; children: React.ReactNode }) {
  const map = {
    green: "bg-success-soft text-success",
    blue: "bg-accent-soft text-accent",
    gray: "bg-subtle text-muted border border-line",
    red: "bg-danger-soft text-danger",
    amber: "bg-warning-soft text-warning",
    violet: "bg-accent-soft text-accent",
  };
  return <span className={cx("inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", map[tone])}>{children}</span>;
}

export function Loading() {
  return (
    <div className="grid animate-pulse grid-cols-2 gap-3 md:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="h-24 rounded-2xl bg-card" />
      ))}
    </div>
  );
}

export function Th({ children, right, className }: { children?: React.ReactNode; right?: boolean; className?: string }) {
  return (
    <th className={cx("whitespace-nowrap px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted", right ? "text-right" : "text-left", className)}>
      {children}
    </th>
  );
}

export function Td({ children, right, className, title }: { children?: React.ReactNode; right?: boolean; className?: string; title?: string }) {
  return (
    <td title={title} className={cx("whitespace-nowrap px-3 py-2.5 text-sm", right && "num text-right", className)}>
      {children}
    </td>
  );
}
