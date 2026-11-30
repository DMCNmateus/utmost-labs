"use client";

import { createClient } from "@/lib/supabase/client";
import { addDays, zonedToUtc } from "@/lib/time";

// Leitura da aba Quizzes. Tudo vem de funções no banco (quiz_resumo, quiz_funil...),
// que já somam as pessoas por etapa: o navegador não baixa um evento por vez.

export type QuizResumo = {
  quiz: string;
  host: string | null;
  visitas: number;
  leads: number;
  checkouts: number;
  vendas: number;
  ultimo: string | null;
};
export type QuizPasso = { kind: "etapa" | "evento" | "venda"; name: string; ordem: number | null; pessoas: number };
export type QuizResposta = { name: string; value: string; pessoas: number };
export type QuizOrigem = { id: string | null; visitas: number; leads: number; checkouts: number; vendas: number };
export type Nivel = "campanha" | "conjunto" | "anuncio";
export type Filtro = { nivel: Nivel | "sem"; id: string | null } | null;

/** Período em datas do fuso escolhido → instantes UTC [início, fim) */
export function intervalo(start: string, end: string, tz: string) {
  return {
    p_start: new Date(zonedToUtc(start, 0, tz)).toISOString(),
    p_end: new Date(zonedToUtc(addDays(end, 1), 0, tz)).toISOString(),
  };
}

function n(v: unknown) {
  return typeof v === "number" ? v : Number(v ?? 0) || 0;
}

export async function loadResumo(start: string, end: string, tz: string): Promise<QuizResumo[]> {
  const { data, error } = await createClient().rpc("quiz_resumo", intervalo(start, end, tz));
  if (error) throw new Error(error.message);
  return ((data ?? []) as QuizResumo[]).map((r) => ({
    ...r,
    visitas: n(r.visitas),
    leads: n(r.leads),
    checkouts: n(r.checkouts),
    vendas: n(r.vendas),
  }));
}

export async function loadQuiz(quiz: string, start: string, end: string, tz: string, filtro: Filtro, nivel: Nivel) {
  const db = createClient();
  const base = { p_quiz: quiz, ...intervalo(start, end, tz) };
  const f = filtro ? { p_nivel: filtro.nivel, p_id: filtro.id } : {};
  const [funil, respostas, origem] = await Promise.all([
    db.rpc("quiz_funil", { ...base, ...f }),
    db.rpc("quiz_respostas", { ...base, ...f }),
    db.rpc("quiz_por_origem", { ...base, p_nivel: nivel }),
  ]);
  const err = funil.error || respostas.error || origem.error;
  if (err) throw new Error(err.message);
  return {
    funil: ((funil.data ?? []) as QuizPasso[]).map((p) => ({ ...p, pessoas: n(p.pessoas) })),
    respostas: ((respostas.data ?? []) as QuizResposta[]).map((r) => ({ ...r, pessoas: n(r.pessoas) })),
    origem: ((origem.data ?? []) as QuizOrigem[]).map((r) => ({
      ...r,
      visitas: n(r.visitas),
      leads: n(r.leads),
      checkouts: n(r.checkouts),
      vendas: n(r.vendas),
    })),
  };
}

/** "meu-quiz" / "ultima_pergunta" → "Meu quiz" / "Ultima pergunta" */
export function rotulo(s: string) {
  const t = s.replace(/[-_]+/g, " ").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const EVENTOS: Record<string, string> = {
  lead: "Deixou o contato",
  checkout: "Clicou para comprar",
  compra: "Comprou",
};
export function rotuloEvento(s: string) {
  return EVENTOS[s] ?? rotulo(s);
}
