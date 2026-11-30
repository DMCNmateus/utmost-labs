import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail } from "@/lib/auth";
import { setObjectStatus } from "@/lib/meta";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TABLE = { campaign: "campaigns", adset: "adsets", ad: "ads" } as const;

/**
 * Liga ou pausa no Meta. Só o dono logado, só objetos das contas acompanhadas,
 * e só com confirm: true (a tela mostra antes o que vai mudar). Tudo vai pro histórico.
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const email = (claims?.claims?.email as string | undefined) ?? null;
  if (!claims?.claims || !isAllowedEmail(email)) return NextResponse.json({ error: "não autenticado" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { level?: string; id?: string; status?: string; confirm?: boolean };
  const level = body.level as keyof typeof TABLE;
  if (!TABLE[level] || !/^\d{5,25}$/.test(body.id ?? "") || (body.status !== "ACTIVE" && body.status !== "PAUSED")) {
    return NextResponse.json({ error: "pedido inválido" }, { status: 400 });
  }
  if (body.confirm !== true) return NextResponse.json({ error: "falta a confirmação" }, { status: 400 });
  console.log(`[meta-status] pedido: ${level} ${body.id} → ${body.status}`);

  const db = createAdminClient();
  const { data: obj } = await db
    .from(TABLE[level])
    .select("id, name, account_id, status, ad_accounts!inner(tracked)")
    .eq("id", body.id!)
    .eq("ad_accounts.tracked", true)
    .maybeSingle();
  if (!obj) return NextResponse.json({ error: "não encontrado nas contas acompanhadas" }, { status: 404 });

  const log = {
    actor_email: email!,
    level,
    object_id: obj.id,
    object_name: obj.name,
    account_id: obj.account_id,
    action: body.status,
  };
  try {
    const r = await setObjectStatus(obj.id, body.status);
    const ok = r.after === body.status;
    await db.from("meta_actions").insert({ ...log, status_before: obj.status, status_after: r.after, ok, error: ok ? null : "o Meta não confirmou a mudança" });
    if (ok) await db.from(TABLE[level]).update({ status: r.effectiveAfter ?? r.after, configured_status: r.after, updated_at: new Date().toISOString() }).eq("id", obj.id);
    return NextResponse.json({ ok, before: obj.status, after: r.after, effective: r.effectiveAfter });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await db.from("meta_actions").insert({ ...log, ok: false, error: msg.slice(0, 500) });
    return NextResponse.json({ ok: false, error: msg }, { status: 502 });
  }
}
