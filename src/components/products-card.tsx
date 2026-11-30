"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Card, CardHeader, Pill } from "./ui";
import { money } from "@/lib/format";

type Product = { id: string; gateway: string; external_id: string; name: string; role: string | null; price: number | null; currency: string | null; offer_id: string | null };
type Offer = { id: string; code: string; name: string };

const ROLES = [
  { value: "", label: "— (conta como principal)" },
  { value: "main", label: "Principal" },
  { value: "bump", label: "Order bump" },
  { value: "upsell1", label: "Upsell 1" },
  { value: "upsell2", label: "Upsell 2" },
  { value: "downsell", label: "Downsell" },
];

/** Produtos chegam sozinhos pelo webhook; aqui você diz o papel de cada um e a oferta. */
export function ProductsCard() {
  const [products, setProducts] = useState<Product[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [newOffer, setNewOffer] = useState({ code: "", name: "" });
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const supabase = createClient();
    const [p, o] = await Promise.all([
      supabase.from("products").select("id,gateway,external_id,name,role,price,currency,offer_id").order("created_at"),
      supabase.from("offers").select("id,code,name").order("code"),
    ]);
    setProducts((p.data as Product[]) ?? []);
    setOffers((o.data as Offer[]) ?? []);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function update(id: string, patch: Partial<Product>) {
    setProducts((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    const { error } = await createClient().from("products").update(patch).eq("id", id);
    setMsg(error ? `Não salvou: ${error.message}` : "Salvo.");
    if (error) load();
  }

  async function addOffer() {
    const code = newOffer.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!code || !newOffer.name.trim()) return setMsg("Preencha o código e o nome da oferta.");
    const { error } = await createClient().from("offers").insert({ code, name: newOffer.name.trim() });
    setMsg(error ? `Não criou: ${error.message}` : `Oferta ${code} criada.`);
    setNewOffer({ code: "", name: "" });
    load();
  }

  return (
    <Card className="mb-4">
      <CardHeader
        title="Ofertas e produtos"
        hint="Cada produto aparece aqui sozinho na primeira venda ou checkout. Diga o papel (pro CPA e o funil) e a oferta (pros filtros e o Creative Hub)."
      />
      <div className="space-y-4 px-5 pb-5 pt-3">
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted">Código da oferta</span>
            <input
              value={newOffer.code}
              onChange={(e) => setNewOffer({ ...newOffer, code: e.target.value })}
              placeholder="ex.: SKILLS"
              className="h-9 w-36 rounded-lg border border-line bg-card px-2 font-mono text-sm uppercase"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted">Nome</span>
            <input
              value={newOffer.name}
              onChange={(e) => setNewOffer({ ...newOffer, name: e.target.value })}
              placeholder="ex.: Curso Completo"
              className="h-9 w-56 rounded-lg border border-line bg-card px-2 text-sm"
            />
          </label>
          <button type="button" onClick={addOffer} className="inline-flex h-9 items-center gap-1 rounded-lg border border-line px-3 text-sm hover:bg-subtle">
            <Plus size={14} /> Criar oferta
          </button>
          <span className="text-xs text-muted">O código é o começo do nome da campanha e do anúncio (ex.: SKILLS | 18-11-26 …).</span>
        </div>
        {offers.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {offers.map((o) => (
              <Pill key={o.id} tone="blue">
                {o.code} · {o.name}
              </Pill>
            ))}
          </div>
        )}

        {products.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-sm text-muted">Nenhum produto ainda.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full text-sm">
              <thead className="bg-subtle text-left text-[11px] uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-3 py-2">Produto</th>
                  <th className="px-3 py-2">Gateway</th>
                  <th className="px-3 py-2 text-right">Preço</th>
                  <th className="px-3 py-2">Papel</th>
                  <th className="px-3 py-2">Oferta</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id} className="border-t border-line">
                    <td className="px-3 py-2">
                      <p className="text-fg">{p.name}</p>
                      <p className="font-mono text-[11px] text-muted">id {p.external_id}</p>
                    </td>
                    <td className="px-3 py-2 capitalize">{p.gateway}</td>
                    <td className="num px-3 py-2 text-right">{p.price !== null ? money(Number(p.price), p.currency === "USD" ? "USD" : "BRL") : "sem dados"}</td>
                    <td className="px-3 py-2">
                      <select value={p.role ?? ""} onChange={(e) => update(p.id, { role: e.target.value || null })} className="h-8 rounded-lg border border-line bg-card px-2 text-sm">
                        {ROLES.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2">
                      <select value={p.offer_id ?? ""} onChange={(e) => update(p.id, { offer_id: e.target.value || null })} className="h-8 rounded-lg border border-line bg-card px-2 text-sm">
                        <option value="">— sem oferta</option>
                        {offers.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.code} · {o.name}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {msg && <p className="text-xs text-muted">{msg}</p>}
      </div>
    </Card>
  );
}
