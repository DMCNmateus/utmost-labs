import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isOwnerRequest } from "@/lib/owner";
import { adPreview, PREVIEW_FORMATS, type PreviewFormat } from "@/lib/meta";

export const dynamic = "force-dynamic";

// Pré-visualização oficial do Meta de um anúncio (o mesmo quadro do Gerenciador).
export async function GET(req: Request) {
  if (!(await isOwnerRequest())) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const u = new URL(req.url);
  const ad = u.searchParams.get("ad") ?? "";
  const format = (u.searchParams.get("format") ?? "MOBILE_FEED_STANDARD") as PreviewFormat;
  if (!/^\d{5,25}$/.test(ad) || !PREVIEW_FORMATS.includes(format)) {
    return NextResponse.json({ error: "anúncio ou formato inválido" }, { status: 400 });
  }
  // só anúncios das contas que o painel acompanha
  const db = createAdminClient();
  const { data: row } = await db.from("ads").select("id, story_id, ad_accounts!inner(tracked)").eq("id", ad).eq("ad_accounts.tracked", true).maybeSingle();
  if (!row) return NextResponse.json({ error: "anúncio não encontrado" }, { status: 404 });
  try {
    const src = await adPreview(ad, format);
    const permalink = row.story_id ? `https://www.facebook.com/${String(row.story_id).replace("_", "/posts/")}` : null;
    return NextResponse.json({ src, permalink }, { headers: { "Cache-Control": "private, max-age=600" } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
