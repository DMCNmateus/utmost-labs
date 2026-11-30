import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Rota de sincronização: só com "Authorization: Bearer <segredo>".
 * O segredo vive no Vault do Supabase e é conferido lá (função check_sync_secret),
 * então ele não precisa existir na Vercel nem passar por aqui em texto.
 */
export async function hasValidSyncSecret(req: Request, db: SupabaseClient): Promise<boolean> {
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (got.length < 32 || got.length > 200) return false;
  const { data, error } = await db.rpc("check_sync_secret", { token: got });
  return !error && data === true;
}
