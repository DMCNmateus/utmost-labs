"use client";

import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadSettings, saveSettings } from "@/lib/settings-db";
import type { Dataset, Platform, Rules, Settings } from "@/lib/types";
import { buildSampleDataset } from "@/lib/sample";
import { loadRealDataset } from "@/lib/real-data";
import { resolvePeriod, type Period, type ResolvedPeriod } from "@/lib/time";
import type { Filters } from "@/lib/metrics";
import type { CustomMetric } from "@/lib/meta-metrics";

export const DEFAULT_SETTINGS: Settings = {
  timezone: "America/Sao_Paulo",
  currency: "BRL",
  adTaxPct: 12.15,
  revenueTaxPct: 0,
  costPerSale: 0,
};

export const DEFAULT_RULES: Rules = {
  validated: { salesOn: true, minSales: 3, metricOn: true, metric: "roas", minValue: 1.8 },
  champion: { salesOn: true, minSales: 30, metricOn: true, metric: "roas", minValue: 1.8 },
  minSpend: 0.01,
  testDays: 7,
};

type State = {
  ds: Dataset | null;
  loadError: string | null;
  refreshing: boolean;
  refresh: () => void;
  /** relê o banco sem sincronizar com o Meta */
  reload: () => Promise<void>;
  platform: Platform;
  setPlatform: (p: Platform) => void;
  period: Period;
  setPeriod: (p: Period) => void;
  resolved: ResolvedPeriod;
  accountId: string;
  setAccountId: (v: string) => void;
  offerId: string;
  setOfferId: (v: string) => void;
  settings: Settings;
  setSettings: (s: Settings) => void;
  rules: Rules;
  setRules: (r: Rules) => void;
  filters: Filters;
  now: number;
  finishedLevas: string[];
  toggleFinishedLeva: (id: string) => void;
  saveState: SaveState;
  customMetrics: CustomMetric[];
  setCustomMetrics: (v: CustomMetric[]) => void;
};

export type SaveState = "loading" | "saving" | "saved" | "error";

const Ctx = createContext<State | null>(null);

// Preferências por navegador (fuso, moeda, régua). Na Etapa 3 a régua e os impostos vão pro banco.
function usePersisted<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(initial);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      // lê a preferência salva só depois de montar, pra não divergir do HTML do servidor
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (raw) setV({ ...initial, ...JSON.parse(raw) });
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const set = useCallback(
    (nv: T) => {
      setV(nv);
      try {
        localStorage.setItem(key, JSON.stringify(nv));
      } catch {}
    },
    [key],
  );
  return [v, set];
}

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [ds, setDs] = useState<Dataset | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [refreshing, setRefreshing] = useState(false);
  const [platform, setPlatform] = usePersisted<Platform>("platform", "meta");
  const [period, setPeriod] = useState<Period>({ preset: "today", start: "", end: "" });
  const [accountId, setAccountId] = useState("all");
  const [offerId, setOfferId] = useState("all");
  const [settings, setSettingsState] = useState<Settings>(DEFAULT_SETTINGS);
  const [rules, setRulesState] = useState<Rules>(DEFAULT_RULES);
  const [saveState, setSaveState] = useState<SaveState>("loading");
  const [customMetrics, setCustomMetricsState] = useState<CustomMetric[]>([]);
  const latest = useRef({ settings: DEFAULT_SETTINGS, rules: DEFAULT_RULES, customMetrics: [] as CustomMetric[] });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Configurações e régua vêm do banco (tabela settings) e são salvas lá, com meio segundo de folga.
  useEffect(() => {
    let alive = true;
    loadSettings().then((r) => {
      if (!alive) return;
      if (r) {
        latest.current = { settings: r.settings, rules: { ...DEFAULT_RULES, ...r.rules }, customMetrics: r.customMetrics };
        setSettingsState(latest.current.settings);
        setRulesState(latest.current.rules);
        setCustomMetricsState(r.customMetrics);
        setSaveState("saved");
      } else {
        setSaveState("error");
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  const scheduleSave = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setSaveState("saving");
    timer.current = setTimeout(async () => {
      const ok = await saveSettings(latest.current.settings, latest.current.rules, latest.current.customMetrics);
      setSaveState(ok ? "saved" : "error");
    }, 500);
  }, []);
  const setSettings = useCallback(
    (v: Settings) => {
      latest.current = { ...latest.current, settings: v };
      setSettingsState(v);
      scheduleSave();
    },
    [scheduleSave],
  );
  const setCustomMetrics = useCallback(
    (v: CustomMetric[]) => {
      latest.current = { ...latest.current, customMetrics: v };
      setCustomMetricsState(v);
      scheduleSave();
    },
    [scheduleSave],
  );
  const setRules = useCallback(
    (v: Rules) => {
      latest.current = { ...latest.current, rules: v };
      setRulesState(v);
      scheduleSave();
    },
    [scheduleSave],
  );
  const [finished, setFinished] = usePersisted<{ ids: string[] }>("finished-levas", { ids: [] });
  const finishedLevas = finished.ids;
  const toggleFinishedLeva = useCallback(
    (id: string) =>
      setFinished({ ids: finishedLevas.includes(id) ? finishedLevas.filter((x) => x !== id) : [...finishedLevas, id] }),
    [finishedLevas, setFinished],
  );

  // Dados reais do Supabase. Os de exemplo só com ?exemplo=1 no endereço.
  const load = useCallback(async () => {
    const t = Date.now();
    setNow(t);
    const sample = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("exemplo") === "1";
    if (sample) {
      setDs(buildSampleDataset(t));
      return;
    }
    try {
      setDs(await loadRealDataset());
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  // "Atualizar": puxa do Meta e a cotação agora (mesma rotina do agendador) e recarrega
  const refresh = useCallback(async () => {
    setRefreshing(true);
    if (!ds?.isSample) await fetch("/api/refresh?days=3", { method: "POST" }).catch(() => null);
    await load();
    setRefreshing(false);
  }, [load, ds?.isSample]);

  const resolved = useMemo(
    () => resolvePeriod(period, settings.timezone, now),
    [period, settings.timezone, now],
  );
  const filters = useMemo<Filters>(
    () => ({ period: resolved, accountId, offerId, platform }),
    [resolved, accountId, offerId, platform],
  );

  const value: State = {
    ds, loadError, refreshing, refresh, reload: load, platform, setPlatform, period, setPeriod, resolved,
    accountId, setAccountId, offerId, setOfferId, settings, setSettings, rules, setRules, filters, now,
    finishedLevas, toggleFinishedLeva, saveState, customMetrics, setCustomMetrics,
  };
  return <Ctx value={value}>{children}</Ctx>;
}

export function useAppState() {
  const v = use(Ctx);
  if (!v) throw new Error("useAppState fora do AppStateProvider");
  return v;
}
