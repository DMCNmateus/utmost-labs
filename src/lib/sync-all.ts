import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { runMetaSync } from "./sync-meta";
import { syncFx } from "./fx";

/** Uma rodada completa: cotação do dólar + gasto do Meta. As vendas chegam pelo webhook. */
export async function runFullSync(db: SupabaseClient, days: number) {
  let fx: { ok: boolean; days?: number; error?: string };
  try {
    const r = await syncFx(db);
    fx = { ok: true, days: r.days };
  } catch (e) {
    fx = { ok: false, error: e instanceof Error ? e.message : String(e) };
    await db.from("sync_runs").insert({ source: "fx", finished_at: new Date().toISOString(), ok: false, message: fx.error?.slice(0, 500) });
  }
  const meta = await runMetaSync(db, days);
  return { ok: meta.ok && fx.ok, fx, meta: meta.results };
}
