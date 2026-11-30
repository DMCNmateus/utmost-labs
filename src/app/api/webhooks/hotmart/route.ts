import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeHeaders, storeRawEvent } from "@/lib/webhooks/common";
import { hotmartMeta } from "@/lib/webhooks/hotmart";
import { processStoredEvent } from "@/lib/webhooks/run";
import { safeEqual } from "@/lib/webhooks/secret";

export const dynamic = "force-dynamic";

// Hotmart · Webhook 2.0.0. Valida o hottok (cabeçalho X-HOTMART-HOTTOK) antes de tudo.
export async function POST(req: Request) {
  if (!process.env.HOTMART_HOTTOK) {
    return NextResponse.json({ error: "HOTMART_HOTTOK não configurado" }, { status: 503 });
  }
  if (!safeEqual(req.headers.get("x-hotmart-hottok"), process.env.HOTMART_HOTTOK)) {
    return NextResponse.json({ error: "hottok inválido" }, { status: 401 });
  }

  const text = await req.text();
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const db = createAdminClient();
  const { event, tx, key } = hotmartMeta(body);
  const receivedAt = new Date().toISOString();
  let stored;
  try {
    stored = await storeRawEvent(db, { gateway: "hotmart", eventType: event, transactionId: tx, dedupeKey: key, payload: body, headers: safeHeaders(req) });
  } catch (e) {
    // não conseguiu nem guardar: devolve erro pra Hotmart tentar de novo
    return NextResponse.json({ error: e instanceof Error ? e.message : "erro ao guardar" }, { status: 500 });
  }
  if (stored.alreadyProcessed) return NextResponse.json({ ok: true, duplicate: true });

  const r = await processStoredEvent(db, "hotmart", stored.id, body, receivedAt);
  // evento guardado = recebido. Se o processamento falhou, fica anotado e é reprocessado pelo painel.
  return NextResponse.json({ ok: r.ok, event: stored.id });
}
