import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isOwnerRequest } from "@/lib/owner";
import { processStoredEvent } from "@/lib/webhooks/run";
import type { Gateway } from "@/lib/webhooks/common";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Reprocessa eventos guardados que deram erro (ou ids escolhidos), a partir do conteúdo bruto.
export async function POST(req: Request) {
  if (!(await isOwnerRequest())) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { ids?: number[] };
  const db = createAdminClient();
  let q = db.from("webhook_events").select("id, gateway, payload, received_at").order("id").limit(500);
  q = body.ids?.length ? q.in("id", body.ids) : q.is("processed_at", null);
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const out = [];
  for (const ev of data ?? []) {
    const r = await processStoredEvent(db, ev.gateway as Gateway, ev.id, ev.payload, ev.received_at);
    out.push({ id: ev.id, ok: r.ok, error: r.ok ? undefined : r.error });
  }
  return NextResponse.json({ processed: out.length, results: out });
}
