import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runFullSync } from "@/lib/sync-all";
import { isOwnerRequest } from "@/lib/owner";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

// Botão "Atualizar" do painel: mesma sincronização, autorizada pela sessão do dono.
export async function POST(req: Request) {
  if (!(await isOwnerRequest())) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const url = new URL(req.url);
  const days = Math.min(35, Math.max(1, Number(url.searchParams.get("days") ?? 3) || 3));
  try {
    return NextResponse.json(await runFullSync(createAdminClient(), days));
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
