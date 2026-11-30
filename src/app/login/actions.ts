"use server";

import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail } from "@/lib/auth";

export type LoginState = { status: "idle" | "sent" | "error"; message?: string };

export async function sendMagicLink(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!email || !email.includes("@")) {
    return { status: "error", message: "Digite um e-mail válido." };
  }

  // Mesma resposta pra e-mail autorizado ou não: não revela quem tem acesso.
  if (!isAllowedEmail(email)) {
    return { status: "sent" };
  }

  const h = await headers();
  const origin =
    h.get("origin") ?? `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${origin}/auth/callback`, shouldCreateUser: true },
  });

  if (error) {
    const wait = /rate|seconds|security purposes/i.test(error.message);
    return {
      status: "error",
      message: wait
        ? "Muitos pedidos seguidos. Espere um minuto e tente de novo."
        : "Não consegui enviar o link agora. Tente de novo em instantes.",
    };
  }
  return { status: "sent" };
}
