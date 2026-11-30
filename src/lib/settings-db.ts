"use client";

import { createClient } from "@/lib/supabase/client";
import type { Rules, Settings } from "./types";
import type { CustomMetric } from "./meta-metrics";

// Configurações e régua ficam na linha única da tabela settings (RLS: só o dono).

type Row = {
  timezone: string;
  currency: string;
  ad_tax_pct: number;
  revenue_tax_pct: number;
  cost_per_sale: number;
  rules: Rules;
  custom_metrics: CustomMetric[] | null;
};

export async function loadSettings(): Promise<{ settings: Settings; rules: Rules; customMetrics: CustomMetric[] } | null> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("settings")
    .select("timezone, currency, ad_tax_pct, revenue_tax_pct, cost_per_sale, rules, custom_metrics")
    .eq("id", 1)
    .maybeSingle<Row>();
  if (error || !data) return null;
  return {
    settings: {
      timezone: data.timezone,
      currency: data.currency === "USD" ? "USD" : "BRL",
      adTaxPct: Number(data.ad_tax_pct),
      revenueTaxPct: Number(data.revenue_tax_pct),
      costPerSale: Number(data.cost_per_sale),
    },
    rules: data.rules,
    customMetrics: Array.isArray(data.custom_metrics) ? data.custom_metrics : [],
  };
}

export async function saveSettings(settings: Settings, rules: Rules, customMetrics: CustomMetric[]): Promise<boolean> {
  const supabase = createClient();
  const { error } = await supabase
    .from("settings")
    .update({
      timezone: settings.timezone,
      currency: settings.currency,
      ad_tax_pct: settings.adTaxPct,
      revenue_tax_pct: settings.revenueTaxPct,
      cost_per_sale: settings.costPerSale,
      rules,
      custom_metrics: customMetrics,
      updated_at: new Date().toISOString(),
    })
    .eq("id", 1);
  return !error;
}
