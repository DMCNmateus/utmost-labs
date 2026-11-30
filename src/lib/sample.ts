// DADOS DE EXEMPLO. Tudo aqui é inventado, só pra mostrar como o painel fica.
// Nas próximas etapas isto é trocado pelos dados reais do Supabase.

import type {
  Ad, AdAccount, AdSet, Campaign, CheckoutEvent, Creative, Dataset, Leva, Offer, Product, Sale, SpendRow,
} from "./types";
import { addDays, todayIn } from "./time";

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SP = "America/Sao_Paulo";
// São Paulo não tem horário de verão desde 2019: o dia local começa às 03:00 UTC.
function localDayStartUtc(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d, 3);
}

// Peso de cada hora do dia (gasto e vendas se concentram à noite).
const PROFILE = [
  0.6, 0.4, 0.25, 0.2, 0.2, 0.3, 0.6, 1.0, 1.3, 1.5, 1.6, 1.7,
  1.8, 1.7, 1.6, 1.6, 1.7, 1.9, 2.2, 2.5, 2.7, 2.6, 2.0, 1.2,
];
const PROFILE_SUM = PROFILE.reduce((a, b) => a + b, 0);

function ddmmyy(date: string) {
  const [y, m, d] = date.split("-");
  return `${d}-${m}-${y.slice(2)}`;
}

export function buildSampleDataset(now = Date.now()): Dataset {
  const r = rng(20261118);
  const gauss = () => {
    const u = 1 - r();
    const v = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const poisson = (lambda: number) => {
    if (lambda <= 0) return 0;
    const L = Math.exp(-Math.min(lambda, 40));
    let k = 0;
    let p = 1;
    do {
      k++;
      p *= r();
    } while (p > L);
    return k - 1;
  };
  const pickHour = (maxHour: number) => {
    let total = 0;
    for (let h = 0; h <= maxHour; h++) total += PROFILE[h];
    let x = r() * total;
    for (let h = 0; h <= maxHour; h++) {
      x -= PROFILE[h];
      if (x <= 0) return h;
    }
    return maxHour;
  };

  const today = todayIn(SP, now);
  const nowHour = Math.floor((now - localDayStartUtc(today)) / 3_600_000);
  const firstDay = addDays(today, -74);

  // cotação USD→BRL por dia
  const fx: Record<string, number> = {};
  let rate = 5.32;
  for (let d = firstDay; d <= today; d = addDays(d, 1)) {
    rate = Math.max(5.0, Math.min(5.8, rate + gauss() * 0.025));
    fx[d] = Math.round(rate * 10000) / 10000;
  }

  const accounts: AdAccount[] = [
    { id: "act_1001", name: "Conta 01 · BM Principal", platform: "meta", currency: "BRL", timezone: SP },
    { id: "act_1002", name: "Conta 02 · BM Principal", platform: "meta", currency: "BRL", timezone: SP },
  ];

  const offers: Offer[] = [
    { id: "off_atlas", code: "ATLAS", name: "Atlas" },
    { id: "off_nova", code: "NOVA", name: "Nova" },
  ];

  const products: Product[] = [
    { id: "p_atlas_main", offerId: "off_atlas", name: "Atlas · Produto principal", role: "main", price: 197, currency: "BRL" },
    { id: "p_atlas_bump", offerId: "off_atlas", name: "Atlas · Order bump", role: "bump", price: 37, currency: "BRL" },
    { id: "p_atlas_up1", offerId: "off_atlas", name: "Atlas · Upsell 1", role: "upsell1", price: 297, currency: "BRL" },
    { id: "p_atlas_up2", offerId: "off_atlas", name: "Atlas · Upsell 2", role: "upsell2", price: 147, currency: "BRL" },
    { id: "p_atlas_down", offerId: "off_atlas", name: "Atlas · Downsell", role: "downsell", price: 97, currency: "BRL" },
    { id: "p_nova_main", offerId: "off_nova", name: "Nova · Main product", role: "main", price: 49, currency: "USD" },
    { id: "p_nova_bump", offerId: "off_nova", name: "Nova · Order bump", role: "bump", price: 17, currency: "USD" },
    { id: "p_nova_up1", offerId: "off_nova", name: "Nova · Upsell 1", role: "upsell1", price: 97, currency: "USD" },
    { id: "p_nova_up2", offerId: "off_nova", name: "Nova · Upsell 2", role: "upsell2", price: 47, currency: "USD" },
    { id: "p_nova_down", offerId: "off_nova", name: "Nova · Downsell", role: "downsell", price: 27, currency: "USD" },
  ];
  const prod = (offer: string, role: string) => products.find((p) => p.offerId === offer && p.role === role)!;

  const campaigns: Campaign[] = [];
  const adsets: AdSet[] = [];
  const ads: Ad[] = [];
  const spend: SpendRow[] = [];
  const sales: Sale[] = [];
  const checkouts: CheckoutEvent[] = [];
  const levas: Leva[] = [];
  const creatives: Creative[] = [];

  let idSeq = 1;
  const nid = (p: string) => `${p}_${(idSeq++).toString().padStart(5, "0")}`;
  let buyerSeq = 1;

  const COPYWRITERS = ["JO", "AN", "RF"];
  const EDITORS = ["MA", "LU", "PE"];

  function makeSales(offer: Offer, adId: string, adsetId: string, campaignId: string, day: string, dailySpend: number, q: number, maxHour: number) {
    const main = prod(offer.id, "main");
    const mainBrl = main.currency === "USD" ? main.price * fx[day] : main.price;
    const n = poisson((dailySpend * q) / (mainBrl * 1.38));
    const gateway = offer.code === "ATLAS" ? "hotmart" : "cartpanda";
    for (let i = 0; i < n; i++) {
      const hour = pickHour(maxHour);
      const t = localDayStartUtc(day) + hour * 3_600_000 + Math.floor(r() * 3_600_000);
      if (t > now) continue;
      const attributed = r() < 0.87;
      const email = `cliente${buyerSeq++}@exemplo.com`;
      const mk = (p: Product, at: number, parent: string | null): Sale => {
        const feePct = gateway === "hotmart" ? 0.099 : 0.059;
        const fixed = gateway === "hotmart" ? 1 : 0.3;
        const fee = Math.round((p.price * feePct + fixed) * 100) / 100;
        const roll = r();
        const status = roll < 0.05 ? "refunded" : roll < 0.058 ? "chargeback" : "approved";
        let refundedAt: number | null = null;
        if (status !== "approved") {
          refundedAt = at + Math.floor((1 + r() * 9) * 86_400_000);
        }
        const finalStatus = refundedAt !== null && refundedAt > now ? "approved" : status;
        return {
          id: nid("sale"),
          gateway,
          transactionId: (gateway === "hotmart" ? "HP" : "CP") + Math.floor(r() * 1e10).toString().padStart(10, "0"),
          approvedAt: at,
          refundedAt: finalStatus === "approved" ? null : refundedAt,
          productId: p.id,
          gross: p.price,
          net: Math.round((p.price - fee) * 100) / 100,
          fee,
          currency: p.currency,
          status: finalStatus,
          buyerEmail: email,
          campaignId: attributed ? campaignId : null,
          adsetId: attributed ? adsetId : null,
          adId: attributed ? adId : null,
          parentSaleId: parent,
        };
      };
      const s = mk(main, t, null);
      sales.push(s);
      const nCheck = 2 + poisson(0.8);
      for (let c = 0; c < nCheck; c++) {
        const ct = t - Math.floor(r() * 3_600_000 * 3);
        if (ct > localDayStartUtc(firstDay)) checkouts.push({ t: ct, offerId: offer.id, gateway });
      }
      if (r() < 0.34) sales.push(mk(prod(offer.id, "bump"), t, s.id));
      const tookUp1 = r() < 0.21;
      if (tookUp1) {
        const ut = t + 4 * 60_000;
        if (ut <= now) sales.push(mk(prod(offer.id, "upsell1"), ut, s.id));
        if (r() < 0.38) {
          const u2 = t + 8 * 60_000;
          if (u2 <= now) sales.push(mk(prod(offer.id, "upsell2"), u2, s.id));
        }
      } else if (r() < 0.16) {
        const dt = t + 6 * 60_000;
        if (dt <= now) sales.push(mk(prod(offer.id, "downsell"), dt, s.id));
      }
    }
    // checkouts que não viraram compra também acontecem em dias sem venda
    const extra = poisson(dailySpend / 120);
    for (let c = 0; c < extra; c++) {
      const ct = localDayStartUtc(day) + pickHour(maxHour) * 3_600_000 + Math.floor(r() * 3_600_000);
      if (ct <= now) checkouts.push({ t: ct, offerId: offer.id, gateway });
    }
  }

  function runAd(offer: Offer, adId: string, adsetId: string, campaignId: string, from: string, to: string, base: number, q: number) {
    for (let d = from; d <= to && d <= today; d = addDays(d, 1)) {
      const daily = base * (0.75 + r() * 0.5);
      const maxHour = d === today ? Math.max(0, Math.min(23, nowHour)) : 23;
      let used = 0;
      for (let h = 0; h <= maxHour; h++) {
        const v = Math.round(((daily * PROFILE[h]) / PROFILE_SUM) * 100) / 100;
        if (v <= 0) continue;
        spend.push({ adId, t: localDayStartUtc(d) + h * 3_600_000, spend: v });
        used += v;
      }
      makeSales(offer, adId, adsetId, campaignId, d, used, q * (0.8 + r() * 0.4), maxHour);
    }
  }

  const plan: Record<string, { levaDays: number[]; untested: number }> = {
    ATLAS: { levaDays: [-70, -58, -46, -34, -22, -5], untested: 1 },
    NOVA: { levaDays: [-66, -50, -36, -24, -12], untested: 1 },
  };

  for (const offer of offers) {
    const { levaDays, untested } = plan[offer.code];
    const scaleCampaigns = accounts.map((acc) => {
      const c: Campaign = {
        id: nid("cmp"),
        accountId: acc.id,
        name: `${offer.code} | ${ddmmyy(addDays(today, levaDays[0] + 9))} | CBO escala`,
        status: "ACTIVE",
        dailyBudget: offer.code === "ATLAS" ? 1500 : 900,
      };
      campaigns.push(c);
      const as: AdSet = { id: nid("as"), campaignId: c.id, name: "Aberto · Advantage+", status: "ACTIVE", dailyBudget: null };
      adsets.push(as);
      return { campaign: c, adset: as };
    });

    const totalLevas = levaDays.length + untested;
    for (let li = 0; li < totalLevas; li++) {
      const levaCode = "L" + String(li + 1).padStart(2, "0");
      const created = li < levaDays.length ? addDays(today, levaDays[li]) : addDays(today, -1);
      const leva: Leva = {
        id: `leva_${offer.code.toLowerCase()}_${levaCode.toLowerCase()}`,
        offerId: offer.id,
        code: levaCode,
        name: `${offer.code} ${levaCode} · ${["Ganchos de dor", "Prova social", "UGC depoimentos", "Antes e depois", "Notícia", "Mito x verdade", "Ganchos curtos"][li % 7]}`,
        createdAt: created,
        manualFinished: false,
      };
      levas.push(leva);
      const isUntested = li >= levaDays.length;
      const n = 8 + Math.floor(r() * 8);
      const account = accounts[li % 2];
      const camp: Campaign = {
        id: nid("cmp"),
        accountId: account.id,
        name: `${offer.code} | ${ddmmyy(created)} | ABO teste ${levaCode}`,
        status: isUntested ? "PAUSED" : li >= levaDays.length - 2 ? "ACTIVE" : "PAUSED",
        dailyBudget: null,
      };
      if (!isUntested) campaigns.push(camp);

      for (let ci = 0; ci < n; ci++) {
        const g = 1 + (ci % 5);
        const c = 1 + (Math.floor(ci / 5) % 3);
        const f = 1 + (Math.floor(ci / 3) % 3);
        const code = `${offer.code}.${levaCode}.G${g}.C${c}.F${f}`;
        if (creatives.some((x) => x.code === code)) continue;
        const cw = COPYWRITERS[Math.floor(r() * COPYWRITERS.length)];
        const ed = EDITORS[Math.floor(r() * EDITORS.length)];
        creatives.push({
          code,
          offerId: offer.id,
          levaId: leva.id,
          hook: `G${g}`,
          copy: `C${c}`,
          format: ["Vídeo 9:16", "Vídeo 4:5", "Imagem 1:1"][f - 1],
          copywriter: cw,
          editor: ed,
          videoUrl: `https://exemplo.com/criativos/${code}.mp4`,
        });
        if (isUntested) continue;

        // a qualidade melhora de leva pra leva (é o que a tela de assertividade mostra)
        const q = Math.max(0.15, (0.75 + li * 0.13) * Math.exp(gauss() * 0.6));
        const adset: AdSet = { id: nid("as"), campaignId: camp.id, name: `${code} · aberto 25-55`, status: camp.status, dailyBudget: 80 };
        adsets.push(adset);
        const ad: Ad = { id: nid("ad"), adsetId: adset.id, name: `${code}.CP-${cw}.ED-${ed}`, status: camp.status };
        ads.push(ad);
        const testLen = q < 0.6 ? 3 + Math.floor(r() * 2) : q > 1.3 ? 12 : 7;
        runAd(offer, ad.id, adset.id, camp.id, created, addDays(created, testLen - 1), 80, q);

        if (q > 1.75) {
          const sc = scaleCampaigns[(li + 1) % 2];
          const sad: Ad = { id: nid("ad"), adsetId: sc.adset.id, name: `${code}.CP-${cw}.ED-${ed}`, status: "ACTIVE" };
          ads.push(sad);
          runAd(offer, sad.id, sc.adset.id, sc.campaign.id, addDays(created, 8), today, 260 + r() * 260, q * 0.85);
        }
      }
    }
  }

  // um anúncio fora do padrão de nome, pra mostrar a leva coringa "Sem leva"
  {
    const offer = offers[0];
    const c: Campaign = { id: nid("cmp"), accountId: "act_1001", name: `ATLAS | ${ddmmyy(addDays(today, -15))} | Remarketing`, status: "ACTIVE", dailyBudget: 120 };
    campaigns.push(c);
    const as: AdSet = { id: nid("as"), campaignId: c.id, name: "Remarketing 7 dias", status: "ACTIVE", dailyBudget: null };
    adsets.push(as);
    for (const nm of ["ATLAS.G9.C1.F1 remarketing depoimento", "Vídeo depoimento Joana"]) {
      const ad: Ad = { id: nid("ad"), adsetId: as.id, name: nm, status: "ACTIVE" };
      ads.push(ad);
      runAd(offer, ad.id, as.id, c.id, addDays(today, -15), today, 60, 1.6);
    }
  }

  sales.sort((a, b) => a.approvedAt - b.approvedAt);

  // métricas do Meta de exemplo por anúncio e dia, proporcionais ao gasto
  const byAdDay = new Map<string, number>();
  for (const row of spend) {
    const d = new Date(row.t - 3 * 3_600_000).toISOString().slice(0, 10);
    const k = row.adId + "|" + d;
    byAdDay.set(k, (byAdDay.get(k) ?? 0) + row.spend);
  }
  const insights: Dataset["insights"] = [];
  for (const [k, sp] of byAdDay) {
    const [adId, date] = k.split("|");
    const impressions = Math.round(sp * (55 + r() * 30));
    const clicks = Math.round(impressions * (0.012 + r() * 0.012));
    const lpv = Math.round(clicks * (0.7 + r() * 0.2));
    const ic = Math.round(lpv * (0.08 + r() * 0.08));
    insights.push({
      adId, date, spend: sp, impressions, reach: Math.round(impressions / 1.4), linkClicks: clicks, landingPageViews: lpv,
      initiateCheckouts: ic, purchases: Math.round(ic * 0.4), purchaseValue: null,
      actions: { link_click: clicks, landing_page_view: lpv, "offsite_conversion.fb_pixel_initiate_checkout": ic },
    });
  }

  return {
    isSample: true,
    lastSyncAt: now - 4 * 60_000,
    accounts,
    campaigns,
    adsets,
    ads,
    spend,
    insights,
    offers,
    products,
    sales,
    checkouts,
    fx,
    levas,
    creatives,
    sources: { meta: true, tiktok: false, hotmart: true, cartpanda: true },
  };
}
