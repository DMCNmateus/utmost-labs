"use client";

import { useActionState } from "react";
import { sendMagicLink, type LoginState } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(sendMagicLink, {
    status: "idle",
  });

  if (state.status === "sent") {
    return (
      <div className="rounded-lg bg-success-soft px-4 py-3 text-sm text-success">
        Se esse e-mail tiver acesso, o link chega em instantes. Abra no mesmo navegador.
      </div>
    );
  }

  return (
    <form action={action} className="space-y-3">
      <label className="block text-sm font-medium text-fg" htmlFor="email">
        E-mail
      </label>
      <input
        id="email"
        name="email"
        type="email"
        required
        autoComplete="email"
        className="w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm text-fg outline-none focus:border-accent"
        placeholder="voce@exemplo.com"
      />
      {state.status === "error" && <p className="text-sm text-danger">{state.message}</p>}
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
      >
        {pending ? "Enviando…" : "Enviar link de acesso"}
      </button>
    </form>
  );
}
