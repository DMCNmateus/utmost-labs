import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { markProcessed, processNormalized, type Gateway, type Normalized } from "./common";
import { normalizeHotmart } from "./hotmart";
import { DEFAULT_CARTPANDA_FEES, normalizeCartpanda, type CartpandaFees } from "./cartpanda";

export function normalizeEvent(gateway: Gateway, payload: unknown, receivedAt: string, fees?: CartpandaFees): Normalized[] {
  if (gateway === "hotmart") return [normalizeHotmart(payload as Parameters<typeof normalizeHotmart>[0])];
  return normalizeCartpanda(payload as Record<string, unknown>, receivedAt, fees ?? DEFAULT_CARTPANDA_FEES);
}

/** Taxas da Cartpanda salvas em settings.gateway_fees (com o padrão da sua tabela se faltar algo). */
async function loadCartpandaFees(db: SupabaseClient): Promise<CartpandaFees> {
  const { data } = await db.from("settings").select("gateway_fees").eq("id", 1).maybeSingle();
  const cp = (data?.gateway_fees as { cartpanda?: Partial<CartpandaFees> } | null)?.cartpanda ?? {};
  return { ...DEFAULT_CARTPANDA_FEES, ...cp };
}

/** Processa um evento já guardado. Erro fica anotado no evento pra reprocessar. */
export async function processStoredEvent(db: SupabaseClient, gateway: Gateway, eventId: number, payload: unknown, receivedAt: string) {
  try {
    const results = [];
    const fees = gateway === "cartpanda" ? await loadCartpandaFees(db) : undefined;
    for (const n of normalizeEvent(gateway, payload, receivedAt, fees)) results.push(await processNormalized(db, gateway, n, eventId));
    await markProcessed(db, eventId, null);
    return { ok: true, results };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await markProcessed(db, eventId, msg.slice(0, 1000));
    return { ok: false, error: msg };
  }
}
