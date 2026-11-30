"use client";

import { useState } from "react";

export function HourlyChart({ values, format }: { values: number[]; format: (v: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...values);
  const W = 720;
  const H = 200;
  const pad = { l: 28, r: 8, t: 12, b: 24 };
  const bw = (W - pad.l - pad.r) / 24;
  const ticks = [0, Math.ceil(max / 2), max];
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Vendas por hora">
        {ticks.map((t) => {
          const y = pad.t + (H - pad.t - pad.b) * (1 - t / max);
          return (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y} y2={y} stroke="var(--chart-grid)" />
              <text x={pad.l - 6} y={y + 3} textAnchor="end" fontSize="10" fill="var(--muted)">
                {t}
              </text>
            </g>
          );
        })}
        {values.map((v, h) => {
          const bh = (H - pad.t - pad.b) * (v / max);
          const x = pad.l + h * bw;
          return (
            <g key={h} onMouseEnter={() => setHover(h)} onMouseLeave={() => setHover(null)}>
              <rect x={x} y={pad.t} width={bw} height={H - pad.t - pad.b} fill="transparent" />
              <rect
                x={x + bw * 0.18}
                y={H - pad.b - bh}
                width={bw * 0.64}
                height={Math.max(bh, v > 0 ? 2 : 0)}
                rx={3}
                fill="var(--chart-1)"
                opacity={hover === null || hover === h ? 1 : 0.45}
              />
              {h % 3 === 0 && (
                <text x={x + bw / 2} y={H - 8} textAnchor="middle" fontSize="10" fill="var(--muted)">
                  {String(h).padStart(2, "0")}h
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div
          className="pointer-events-none absolute top-0 rounded-lg border border-line bg-card px-2.5 py-1.5 text-xs shadow-md"
          style={{ left: `${((pad.l + hover * bw + bw / 2) / W) * 100}%`, transform: "translateX(-50%)" }}
        >
          <p className="font-semibold text-fg">{String(hover).padStart(2, "0")}:00–{String(hover).padStart(2, "0")}:59</p>
          <p className="text-muted">{format(values[hover])}</p>
        </div>
      )}
    </div>
  );
}
