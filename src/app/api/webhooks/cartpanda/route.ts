import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeHeaders, storeRawEvent } from "@/lib/webhooks/common";
import { cartpandaMeta, sanitizeCartpanda } from "@/lib/webhooks/cartpanda";
import { processStoredEvent } from "@/lib/webhooks/run";
import { safeEqual } from "@/lib/webhooks/secret";

export const dynamic = "force-dynamic";

// Cartpanda não documenta assinatura de webhook: a rota exige um segredo no próprio endereço (?key=).
export async function POST(req: Request) {
  const expected = process.env.CARTPANDA_WEBHOOK_KEY;
  if (!expected) return NextResponse.json({ error: "CARTPANDA_WEBHOOK_KEY não configurado" }, { status: 503 });
  const key = new URL(req.url).searchParams.get("key")?.trim() ?? null;
  if (!safeEqual(key, expected.trim())) {
    // diagnóstico sem expor nada: só se a chave veio e o tamanho dela
    const why = !key ? "sem ?key= no endereço" : `chave diferente (veio com ${key.length} caracteres, esperado ${expected.trim().length})`;
    console.warn(`[cartpanda] recusado: ${why}`);
    return NextResponse.json({ error: "chave inválida" }, { status: 401 });
  }

  const text = await req.text();
  let body: Record<string, unknown>;
  try {
    const parsed = text.trim().startsWith("{") ? JSON.parse(text) : Object.fromEntries(new URLSearchParams(text));
    // o evento traz o próprio endereço do webhook (com a chave) e o QR do Pix: não guarda
    body = sanitizeCartpanda(parsed);
  } catch {
    return NextResponse.json({ error: "corpo inválido" }, { status: 400 });
  }

  const db = createAdminClient();
  const { event, tx, key: dedupe } = cartpandaMeta(body);
  const receivedAt = new Date().toISOString();
  let stored;
  try {
    stored = await storeRawEvent(db, { gateway: "cartpanda", eventType: event, transactionId: tx, dedupeKey: dedupe, payload: body, headers: safeHeaders(req) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "erro ao guardar" }, { status: 500 });
  }
  if (stored.alreadyProcessed) return NextResponse.json({ ok: true, duplicate: true });

  const r = await processStoredEvent(db, "cartpanda", stored.id, body, receivedAt);
  return NextResponse.json({ ok: r.ok, event: stored.id });
}
