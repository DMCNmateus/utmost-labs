import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Cliente do servidor com a chave secreta (ignora a RLS).
 * Usado só no webhook e na sincronização. Nunca importar em componente do navegador.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("SUPABASE_SECRET_KEY não configurada na Vercel");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function hasAdminKey() {
  return !!process.env.SUPABASE_SECRET_KEY;
}
