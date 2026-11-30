"use client";

import { useAppState } from "./app-state";

export function LoadErrorBanner() {
  const { loadError } = useAppState();
  if (!loadError) return null;
  return (
    <div className="mb-4 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
      Não consegui ler os dados do banco: {loadError}. Recarregue a página; se continuar, me avise.
    </div>
  );
}
