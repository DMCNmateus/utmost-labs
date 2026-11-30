import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runFullSync } from "@/lib/sync-all";
import { hasValidSyncSecret } from "@/lib/sync-auth";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

// Chamada pelo agendador do Supabase (pg_cron + pg_net) a cada 15 minutos.
export async function POST(req: Request) {
  const db = createAdminClient();
  if (!(await hasValidSyncSecret(req, db))) return NextResponse.json({ error: "não autorizado" }, { status: 401 });
  const url = new URL(req.url);
  const days = Math.min(35, Math.max(1, Number(url.searchParams.get("days") ?? 3) || 3));
  try {
    return NextResponse.json(await runFullSync(db, days));
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
