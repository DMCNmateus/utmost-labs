"use client";

import type { LucideIcon } from "lucide-react";
import { int, pct } from "@/lib/format";

export type FlowStep = { label: string; icon: LucideIcon; value: number | null; rateName?: string };

// Cor do ponto ao lado do nome de cada etapa: do azul forte ao preto
const DOTS = ["#1f5eff", "#3b74ff", "#0a2a9e", "var(--funnel-fg)"];

/**
 * Funil em faixa contínua, em camadas: cada coluna é uma etapa e a faixa afina
 * conforme as pessoas saem. No topo, o número da etapa; no meio, a % sobre a
 * 1ª etapa; embaixo, a queda contra a etapa anterior e a taxa daquele passo.
 */
export function FlowFunnel({ steps }: { steps: FlowStep[] }) {
  const n = steps.length;
  const W = 1000;
  const H = 340;
  const mid = H / 2;
  const colW = W / n;
  const maxH = H * 0.66;
  const first = steps[0]?.value ?? 0;

  // raiz quadrada: as etapas finais (bem menores) continuam visíveis; o número mostrado é o real
  const thick = steps.map((s) => (s.value !== null && first > 0 ? Math.max(4, maxH * Math.sqrt(Math.min(1, s.value / first))) : 4));

  function band(extra: number) {
    const top: string[] = [];
    const bottom: string[] = [];
    const flat = colW * 0.08;
    const edge = (i: number) => ({
      x0: i === 0 ? 0 : i * colW + flat,
      x1: i === n - 1 ? W : (i + 1) * colW - colW * 0.42,
    });
    for (let i = 0; i < n; i++) {
      const h = thick[i] + extra * (thick[i] / maxH + 0.25);
      const { x0, x1 } = edge(i);
      if (i === 0) top.push(`M ${x0} ${mid - h / 2}`);
      else {
        const px = edge(i - 1).x1;
        const ph = thick[i - 1] + extra * (thick[i - 1] / maxH + 0.25);
        const cx = (px + x0) / 2;
        top.push(`C ${cx} ${mid - ph / 2}, ${cx} ${mid - h / 2}, ${x0} ${mid - h / 2}`);
      }
      top.push(`L ${x1} ${mid - h / 2}`);
    }
    for (let i = n - 1; i >= 0; i--) {
      const h = thick[i] + extra * (thick[i] / maxH + 0.25);
      const { x0, x1 } = edge(i);
      bottom.push(`L ${x1} ${mid + h / 2}`);
      bottom.push(`L ${x0} ${mid + h / 2}`);
      if (i > 0) {
        const px = edge(i - 1).x1;
        const ph = thick[i - 1] + extra * (thick[i - 1] / maxH + 0.25);
        const cx = (px + x0) / 2;
        bottom.push(`C ${cx} ${mid + h / 2}, ${cx} ${mid + ph / 2}, ${px} ${mid + ph / 2}`);
      }
    }
    return top.join(" ") + " " + bottom.join(" ") + " Z";
  }

  const cols = { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` };

  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--funnel-line)] bg-[var(--funnel-bg)]">
      {/* topo: nome da etapa e o número */}
      <div className="grid border-b border-[var(--funnel-line)]" style={cols}>
        {steps.map((s, i) => (
          <div key={s.label} className={`px-4 py-4 sm:px-5 ${i > 0 ? "border-l border-[var(--funnel-line)]" : ""}`}>
            <p className="flex items-center gap-2 text-xs font-medium text-[var(--funnel-muted)] sm:text-sm">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: DOTS[i % DOTS.length] }} />
              <span className="truncate">{s.label}</span>
            </p>
            <p className="num mt-2 text-2xl font-semibold tracking-tight text-[var(--funnel-fg)] sm:text-3xl">{s.value === null ? "—" : int(s.value)}</p>
          </div>
        ))}
      </div>

      {/* faixa */}
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-48 w-full sm:h-64" aria-hidden="true">
          <defs>
            <linearGradient id="ff-main" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0%" stopColor="var(--funnel-main-2)" />
              <stop offset="55%" stopColor="var(--funnel-main)" />
              <stop offset="100%" stopColor="var(--funnel-main)" stopOpacity="0.85" />
            </linearGradient>
            <filter id="ff-glow" x="-20%" y="-60%" width="140%" height="220%">
              <feGaussianBlur stdDeviation="28" />
            </filter>
          </defs>
          {steps.slice(1).map((s, i) => (
            <line key={s.label} x1={(i + 1) * colW} x2={(i + 1) * colW} y1={0} y2={H} stroke="var(--funnel-line)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          <path d={band(150)} fill="var(--funnel-glow)" filter="url(#ff-glow)" />
          <path d={band(150)} fill="var(--funnel-band-2)" opacity={0.85} />
          <path d={band(70)} fill="var(--funnel-band-1)" opacity={0.9} />
          <path d={band(0)} fill="url(#ff-main)" />
        </svg>
        <div className="pointer-events-none absolute inset-0 grid items-center" style={cols}>
          {steps.map((s) => (
            <div key={s.label} className="flex justify-center">
              <span className="glass-chip num rounded-full px-3.5 py-1.5 text-sm font-semibold text-[#1f5eff] sm:px-5 sm:py-2 sm:text-base">
                {s.value !== null && first > 0 ? pct(s.value / first, s.value / first < 0.1 ? 1 : 0) : "—"}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* rodapé: queda e taxa de cada passo */}
      <div className="grid border-t border-[var(--funnel-line)]" style={cols}>
        {steps.map((s, i) => {
          const prev = i > 0 ? steps[i - 1].value : null;
          const drop = s.value !== null && prev ? s.value / prev - 1 : null;
          return (
            <div key={s.label} className={`px-4 py-3 sm:px-5 ${i > 0 ? "border-l border-[var(--funnel-line)]" : ""}`}>
              {i === 0 ? (
                <p className="text-xs text-[var(--funnel-muted)]">início</p>
              ) : (
                <>
                  <p className="hidden text-xs text-[var(--funnel-muted)] sm:block">
                    {s.rateName}:{" "}
                    <strong className="text-[var(--funnel-fg)]">{s.value !== null && prev ? pct(s.value / prev, 1) : "sem dados"}</strong>
                  </p>
                  {drop !== null && (
                    <p className="num mt-0.5 text-xs font-semibold text-[var(--funnel-drop)]">
                      {pct(drop, 0).replace("-", "−")}
                      <span className="hidden sm:inline"> da etapa anterior</span>
                    </p>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
