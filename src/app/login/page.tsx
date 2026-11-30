import { LoginForm } from "./login-form";

export const metadata = { title: "Entrar · UTMs Labs" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  const { erro } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center bg-bg px-4">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-card p-8 shadow-sm">
        <div className="mb-6 flex items-center gap-2">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-accent text-sm font-bold text-white">U</div>
          <div>
            <p className="text-base font-semibold text-fg">UTMs Labs</p>
            <p className="text-xs text-muted">Tracker de vendas</p>
          </div>
        </div>
        <h1 className="mb-1 text-lg font-semibold text-fg">Entrar no painel</h1>
        <p className="mb-6 text-sm text-muted">
          Digite o seu e-mail. Você recebe um link de acesso, sem senha.
        </p>
        {erro === "nao-autorizado" && (
          <p className="mb-4 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
            Esse e-mail não tem acesso ao painel.
          </p>
        )}
        {erro === "link" && (
          <p className="mb-4 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
            O link expirou ou já foi usado. Peça um novo.
          </p>
        )}
        <LoginForm />
      </div>
    </main>
  );
}
