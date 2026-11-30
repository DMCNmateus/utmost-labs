import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

// Recebe as etapas dos quizzes (mandadas pelo /t.js com utmLabs.etapa / resposta / evento).
// Rota pública: não tem login, então tudo é validado aqui e de novo no banco (quiz_ingest).
// O e-mail do lead nunca é guardado: vira um hash, usado só pra achar a venda do mesmo e-mail.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};
const MAX_BODY = 16_000;

/** "AD 08|1202..." (Nome|ID) ou "1202..." → "1202..." (o mesmo do /t.js) */
function idOf(v: unknown): string | null {
  if (typeof v !== "string" || !v) return null;
  let s = v;
  try {
    s = decodeURIComponent(s);
  } catch {}
  s = s.trim();
  if (/^\d{5,30}$/.test(s)) return s;
  const m = s.match(/\|\s*(\d{5,30})\s*$/);
  return m ? m[1] : null;
}

function str(v: unknown, max: number): string | null {
  return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
}

function emailHash(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase(), "utf8").digest("hex");
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function POST(req: Request) {
  const text = await req.text();
  if (text.length > MAX_BODY) return new Response("grande demais", { status: 413, headers: CORS });

  let b: Record<string, unknown>;
  try {
    b = JSON.parse(text);
    if (!b || typeof b !== "object" || Array.isArray(b)) throw new Error();
  } catch {
    return new Response("corpo inválido", { status: 400, headers: CORS });
  }

  const quiz = str(b.quiz, 60);
  const visitor = str(b.visitor, 40);
  if (!quiz || !/^[a-z0-9][a-z0-9-]{0,59}$/.test(quiz) || !visitor || !/^[A-Za-z0-9]{8,40}$/.test(visitor)) {
    return new Response("quiz ou visitante inválido", { status: 400, headers: CORS });
  }

  const o = (b.origem && typeof b.origem === "object" ? b.origem : {}) as Record<string, unknown>;
  const email = str(b.email, 200);
  let host: string | null = null;
  try {
    host = new URL(req.headers.get("origin") || req.headers.get("referer") || "").hostname || null;
  } catch {}

  const events = (Array.isArray(b.events) ? b.events : []).slice(0, 40).map((e) => {
    const x = (e && typeof e === "object" ? e : {}) as Record<string, unknown>;
    return {
      kind: str(x.kind, 20),
      name: str(x.name, 60),
      ordem: typeof x.ordem === "number" && Number.isFinite(x.ordem) ? x.ordem : null,
      value: Array.isArray(x.value) ? x.value.map(String).join(",").slice(0, 300) : str(x.value == null ? null : String(x.value), 300),
    };
  });

  const payload = {
    quiz,
    visitor,
    host,
    utm_source: str(o.utm_source, 200),
    utm_medium: str(o.utm_medium, 200),
    utm_campaign: str(o.utm_campaign, 200),
    utm_content: str(o.utm_content, 200),
    ad_id: idOf(o.utm_content),
    adset_id: idOf(o.utm_medium),
    campaign_id: idOf(o.utm_campaign),
    email_hash: email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? emailHash(email) : null,
    events,
  };

  const { error } = await createAdminClient().rpc("quiz_ingest", { p: payload });
  if (error) {
    console.warn(`[quiz-events] ${quiz}: ${error.message}`);
    return new Response("erro", { status: 400, headers: CORS });
  }
  return new Response(null, { status: 204, headers: CORS });
}
