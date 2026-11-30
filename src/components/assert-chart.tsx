"use client";

import { useState } from "react";
import type { LevaRow } from "@/lib/creative-hub";
import { dateBR, money, pct } from "@/lib/format";
import type { Currency } from "@/lib/types";

/**
 * Evolução da assertividade por leva: uma coluna por leva em ordem de data, com uma linha
 * ligando o topo das colunas. Leva em teste = coluna hachurada; não testada = só o selo, no fim.
 */
export function AssertChart({
  levas, mode, currency, onOpen, showOffer = false,
}: {
  showOffer?: boolean;
  levas: LevaRow[];
  mode: "validated" | "champion";
  currency: Currency;
  onOpen?: (id: string) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const tested = levas.filter((l) => l.status !== "nao_testada" && !l.isWildcard);
  const untested = levas.filter((l) => l.status === "nao_testada" && !l.isWildcard);
  const cols = [...tested, ...untested];

  const rate = (l: LevaRow) => (mode === "validated" ? l.rateValidated : l.rateChampion);
  const maxRate = Math.max(0.05, ...tested.map((l) => rate(l) ?? 0));
  const yMax = Math.min(1, Math.ceil((maxRate * 1.2) / 0.1) * 0.1);

  const colW = 76;
  const W = Math.max(560, cols.length * colW + 60);
  const H = 300;
  const pad = { l: 44, r: 16, t: 34, b: 58 };
  const plotH = H - pad.t - pad.b;
  const x = (i: number) => pad.l + i * colW + colW / 2;
  const y = (v: number) => pad.t + plotH * (1 - v / yMax);
  const ticks = [0, yMax / 2, yMax];

  const points = tested
    .map((l, i) => ({ i, v: rate(l) }))
    .filter((p): p is { i: number; v: number } => p.v !== null);

  return (
    <div className="relative overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="max-w-none" role="img" aria-label="Evolução da assertividade por leva">
        <defs>
          <pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="7" height="7" fill="var(--accent-soft)" />
            <line x1="0" y1="0" x2="0" y2="7" stroke="var(--chart-1)" strokeWidth="3" />
          </pattern>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--chart-grid)" />
            <text x={pad.l - 8} y={y(t) + 3} textAnchor="end" fontSize="10" fill="var(--muted)">
              {Math.round(t * 100)}%
            </text>
          </g>
        ))}

        {cols.map((l, i) => {
          const v = rate(l);
          const isUntested = l.status === "nao_testada";
          const bw = 40;
          const [head, ...rest] = l.name.split(" · ");
          const label = showOffer ? head : `${l.code} · ${rest.join(" · ") || head}`;
          const short = label.length > 12 ? label.slice(0, 11) + "…" : label;
          return (
            <g
              key={l.id}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onClick={() => onOpen?.(l.id)}
              style={{ cursor: onOpen ? "pointer" : "default" }}
            >
              <rect x={x(i) - colW / 2} y={pad.t - 20} width={colW} height={plotH + 20 + pad.b} fill={hover === i ? "var(--subtle)" : "transparent"} />
              {!isUntested && v !== null && (
                <>
                  <rect
                    x={x(i) - bw / 2}
                    y={y(v)}
                    width={bw}
                    height={Math.max(1, pad.t + plotH - y(v))}
                    rx={4}
                    fill={l.status === "em_teste" ? "url(#hatch)" : "var(--chart-1)"}
                    stroke={l.status === "em_teste" ? "var(--chart-1)" : "none"}
                    strokeDasharray={l.status === "em_teste" ? "3 2" : undefined}
                  />
                  <text x={x(i)} y={y(v) - 8} textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--fg)">
                    {pct(v)}
                  </text>
                </>
              )}
              {isUntested && (
                <g>
                  <rect x={x(i) - 34} y={pad.t + plotH - 26} width={68} height={18} rx={9} fill="var(--subtle)" stroke="var(--line)" />
                  <text x={x(i)} y={pad.t + plotH - 14} textAnchor="middle" fontSize="10" fill="var(--muted)">
                    não testada
                  </text>
                </g>
              )}
              <text x={x(i)} y={H - pad.b + 16} textAnchor="middle" fontSize="11" fill="var(--fg)">
                <title>{`${l.name}${l.createdAt ? " · " + dateBR(l.createdAt) : ""}`}</title>
                {short}
              </text>
              <text x={x(i)} y={H - pad.b + 30} textAnchor="middle" fontSize="10" fill="var(--muted)">
                {l.createdAt ? dateBR(l.createdAt).slice(0, 5) : ""}
              </text>
              {l.status === "em_teste" && (
                <g>
                  <rect x={x(i) - 27} y={H - pad.b + 37} width={54} height={16} rx={8} fill="var(--warning-soft)" />
                  <text x={x(i)} y={H - pad.b + 48} textAnchor="middle" fontSize="9.5" fontWeight="600" fill="var(--warning)">
                    em teste
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {points.length > 1 && (
          <polyline
            points={points.map((p) => `${x(p.i)},${y(p.v)}`).join(" ")}
            fill="none"
            stroke="var(--chart-2)"
            strokeWidth="2"
            strokeLinejoin="round"
            pointerEvents="none"
          />
        )}
        {points.map((p) => (
          <circle key={p.i} cx={x(p.i)} cy={y(p.v)} r={3.5} fill="var(--card)" stroke="var(--chart-2)" strokeWidth="2" pointerEvents="none" />
        ))}
      </svg>

      {hover !== null && cols[hover] && (
        <Tooltip l={cols[hover]} mode={mode} currency={currency} left={x(hover)} width={W} />
      )}
    </div>
  );
}

function Tooltip({ l, mode, currency, left, width }: { l: LevaRow; mode: "validated" | "champion"; currency: Currency; left: number; width: number }) {
  const hits = mode === "validated" ? l.validated : l.champions;
  const flip = left > width - 220;
  return (
    <div
      className="pointer-events-none absolute top-2 z-10 w-56 rounded-xl border border-line bg-card p-3 text-xs shadow-lg"
      style={{ left: flip ? left - 232 : left + 16 }}
    >
      <p className="font-semibold text-fg">{l.name}</p>
      <p className="mb-2 text-muted">{l.createdAt ? dateBR(l.createdAt) : ""}</p>
      {l.status === "nao_testada" ? (
        <p className="text-muted">Ainda sem gasto. {l.total} criativos cadastrados.</p>
      ) : (
        <div className="space-y-1">
          <Line k={mode === "validated" ? "Validados" : "Campeões"} v={`${hits} de ${l.tested} testados`} />
          <Line k="Investido" v={money(l.spend, currency)} />
          <Line k="Lucro" v={money(l.profit, currency)} tone={l.profit >= 0 ? "pos" : "neg"} />
          {l.status === "em_teste" && <p className="pt-1 text-warning">Em teste: o número ainda pode mudar.</p>}
        </div>
      )}
    </div>
  );
}

function Line({ k, v, tone }: { k: string; v: string; tone?: "pos" | "neg" }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-muted">{k}</span>
      <span className={`num font-medium ${tone === "pos" ? "text-success" : tone === "neg" ? "text-danger" : "text-fg"}`}>{v}</span>
    </div>
  );
}
