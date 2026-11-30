import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

// Cotação USD→BRL do dia: PTAX de venda do Banco Central (API pública e gratuita).
// Cada dia é gravado uma vez só e nunca é reescrito, pra o histórico não mudar depois.
// Fim de semana e feriado não têm PTAX: o painel usa a do último dia útil anterior.

const BASE = "https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata";

function mmddyyyy(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}-${d.getUTCFullYear()}`;
}

export async function syncFx(db: SupabaseClient, days = 40) {
  const end = new Date();
  const start = new Date(end.getTime() - days * 86_400_000);
  const url =
    `${BASE}/CotacaoDolarPeriodo(dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)` +
    `?@dataInicial='${mmddyyyy(start)}'&@dataFinalCotacao='${mmddyyyy(end)}'` +
    `&$top=1000&$format=json&$select=cotacaoVenda,dataHoraCotacao`;
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`PTAX respondeu ${res.status}`);
  const body = (await res.json()) as { value?: { cotacaoVenda: number; dataHoraCotacao: string }[] };
  // a PTAX do dia é a última publicação daquele dia (o fechamento sai por volta das 13h)
  const byDay = new Map<string, number>();
  for (const v of body.value ?? []) {
    const day = v.dataHoraCotacao.slice(0, 10);
    if (v.cotacaoVenda > 0) byDay.set(day, v.cotacaoVenda);
  }
  const rows = [...byDay].map(([date, usd_brl]) => ({ date, usd_brl, source: "bcb_ptax" }));
  if (rows.length) {
    const { error } = await db.from("fx_rates").upsert(rows, { onConflict: "date", ignoreDuplicates: true });
    if (error) throw new Error(`fx_rates: ${error.message}`);
  }
  return { days: rows.length, last: rows.at(-1) ?? null };
}
