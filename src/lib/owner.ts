import "server-only";
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail } from "@/lib/auth";

/** Confere no servidor se quem chama é o dono logado. */
export async function isOwnerRequest(): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return !!data?.claims && isAllowedEmail(data.claims.email as string | undefined);
}
