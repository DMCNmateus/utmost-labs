import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { refreshAccounts } from "@/lib/sync-meta";
import { isOwnerRequest } from "@/lib/owner";

export const dynamic = "force-dynamic";

// Busca no Meta as contas que o token enxerga e grava na tabela ad_accounts.
export async function POST() {
  if (!(await isOwnerRequest())) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  try {
    const n = await refreshAccounts(createAdminClient());
    return NextResponse.json({ ok: true, found: n });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
