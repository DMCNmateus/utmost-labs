"use client";

import { useMemo } from "react";
import { useAppState } from "./app-state";
import { useHub } from "./use-hub";
import { levaStats, type LevaRow } from "@/lib/creative-hub";
import { todayIn } from "@/lib/time";

export type HubFilter = {
  offerId: string; // "all" ou id
  from: string;
  to: string;
  copywriter: string;
  editor: string;
  accountId: string;
};

/** Aplica os filtros do Creative Hub e recalcula cada leva só com os criativos que sobraram. */
export function useFilteredLevas(f: HubFilter) {
  const { settings, rules, finishedLevas } = useAppState();
  const hub = useHub(f.accountId);
  return useMemo(() => {
    if (!hub) return null;
    const today = todayIn(settings.timezone);
    const levas: LevaRow[] = hub.levas
      .filter((l) => f.offerId === "all" || l.offerId === f.offerId)
      .filter((l) => l.isWildcard || ((!f.from || l.createdAt >= f.from) && (!f.to || l.createdAt <= f.to)))
      .map((l) => {
        const cs = l.creatives.filter(
          (c) => (f.copywriter === "all" || c.copywriter === f.copywriter) && (f.editor === "all" || c.editor === f.editor),
        );
        return levaStats(l, cs, l.offerName, rules, today, finishedLevas);
      })
      .filter((l) => l.total > 0 || (f.copywriter === "all" && f.editor === "all"));
    const copywriters = [...new Set(hub.creatives.map((c) => c.copywriter).filter(Boolean) as string[])].sort();
    const editors = [...new Set(hub.creatives.map((c) => c.editor).filter(Boolean) as string[])].sort();
    return { levas, copywriters, editors, hub };
  }, [hub, f, settings.timezone, rules, finishedLevas]);
}
