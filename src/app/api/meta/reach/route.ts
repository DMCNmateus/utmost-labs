import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isOwnerRequest } from "@/lib/owner";
import { periodReach } from "@/lib/meta";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Alcance e frequência de um período, por campanha / conjunto / anúncio, direto do Meta.
export async function GET(req: Request) {
  if (!(await isOwnerRequest())) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const u = new URL(req.url);
  const since = u.searchParams.get("since") ?? "";
  const until = u.searchParams.get("until") ?? "";
  if (!DATE.test(since) || !DATE.test(until)) return NextResponse.json({ error: "datas inválidas" }, { status: 400 });

  const db = createAdminClient();
  const { data: accounts } = await db.from("ad_accounts").select("id").eq("platform", "meta").eq("tracked", true);
  const out: Record<string, Record<string, { reach: number; frequency: number }>> = { campaign: {}, adset: {}, ad: {} };
  try {
    for (const a of accounts ?? []) {
      for (const level of ["campaign", "adset", "ad"] as const) {
        for (const r of await periodReach(a.id, level, since, until)) out[level][r.id] = { reach: r.reach, frequency: r.frequency };
      }
    }
    return NextResponse.json({ since, until, ...out }, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
