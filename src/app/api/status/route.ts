import { NextResponse } from "next/server";
import { isOwnerRequest } from "@/lib/owner";
import { hasMetaToken, hasMetaWriteToken, META_API_VERSION } from "@/lib/meta";
import { hasAdminKey } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

// Diz só SE cada segredo está configurado. Nunca devolve o valor.
export async function GET() {
  if (!(await isOwnerRequest())) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  return NextResponse.json({
    metaToken: hasMetaToken(),
    metaWriteToken: hasMetaWriteToken(),
    secretKey: hasAdminKey(),
    metaApiVersion: META_API_VERSION,
    hotmartHottok: !!process.env.HOTMART_HOTTOK,
    cartpandaKey: !!process.env.CARTPANDA_WEBHOOK_KEY,
  });
}
