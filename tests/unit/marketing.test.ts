import { describe, it, expect } from "vitest";
import { blackFriday, commercialDates, datesInRange, easter } from "@/lib/marketing/calendar";
import { adMetrics, sumResults } from "@/lib/marketing/ads";
import { buildWeeklySuggestions, type MarketingRadar } from "@/lib/marketing/radar";
import { buildUserPrompt } from "@/lib/marketing/prompt";

describe("calendário comercial", () => {
  it("calcula datas móveis", () => {
    expect(easter(2026)).toBe("2026-04-05");
    expect(easter(2027)).toBe("2027-03-28");
    expect(blackFriday(2026)).toBe("2026-11-27");
    const d = commercialDates(2027, "2019-03-20");
    expect(d.find((x) => x.name === "Dia das Mães")!.date).toBe("2027-05-09");
    expect(d.find((x) => x.name === "Dia dos Pais")!.date).toBe("2027-08-08");
    expect(d.find((x) => x.name === "Aniversário da Bambolê")!.date).toBe("2027-03-20");
  });
  it("inclui datas cujo preparo começa dentro do intervalo", () => {
    const names = datesInRange("2026-11-30", "2026-12-10").map((d) => d.name);
    expect(names).toContain("Natal");
    expect(names).not.toContain("Black Friday");
  });
});

describe("tráfego pago com margem", () => {
  const t = sumResults([{ spend: 500, reach: 8000, impressions: 20000, clicks: 400, leads: null, conversions: 10, revenue: 2000 }]);
  it("calcula CTR, CPC, CPM, CAC e ROAS", () => {
    const m = adMetrics(t, 30);
    expect(m.ctr).toBeCloseTo(2); expect(m.cpc).toBeCloseTo(1.25); expect(m.cpm).toBeCloseTo(25); expect(m.cac).toBe(50); expect(m.roas).toBe(4);
  });
  it("ROAS 4 com margem de 20% dá prejuízo; o equilíbrio é 5", () => {
    const m = adMetrics(t, 20);
    expect(m.breakEvenRoas).toBe(5);
    expect(m.resultAfterAds).toBe(-100);
    expect(m.verdict).toBe("prejuizo");
  });
  it("sem margem conhecida, não há veredito", () => {
    expect(adMetrics(t, null).verdict).toBe("sem_dados");
  });
});

const radar = (over: Partial<MarketingRadar>): MarketingRadar => ({
  today: "2026-11-30", min_margin_pct: 35, stale_days: 60, store_anniversary: null, estoque_disponivel: true, estoque_parado: [], marcas_paradas: [],
  meta: { meta: 100000, realizado: 70000, margem_pct: 30, desconto_medio_pct: 4, dias_restantes: 1, dias_mes: 25 }, caixa_30d: 5000, plano: null,
  publico: { clientes: 0, com_consentimento: 0, inativos_90d: 0 }, campanhas_vigentes: [], colecoes: [], vip: { ultimo_envio: null, proximos: 0 },
  posts_7d: 5, entregas_atrasadas: 0, campanhas_sem_analise: 0, trafego_abaixo_equilibrio: [], ...over,
});

describe("radar semanal", () => {
  it("Natal sem campanha em 30/11 vira alerta prioritário", () => {
    const s = buildWeeklySuggestions(radar({}), 30);
    expect(s.find((x) => x.id === "data-Natal")!.priority).toBe(1);
  });
  it("sem estoque cadastrado, não recomenda promoção de produto", () => {
    const s = buildWeeklySuggestions(radar({ estoque_disponivel: false, estoque_parado: null }), 30);
    expect(s.map((x) => x.id)).toContain("sem-estoque");
    expect(s.map((x) => x.id)).not.toContain("parado");
  });
  it("produto parado sem espaço para desconto vira alerta; com espaço vira promoção limitada ao desconto máximo", () => {
    const s = buildWeeklySuggestions(radar({ estoque_parado: [
      { id: "1", nome: "Jaqueta", sku: "J", marca: "Kyly", categoria: null, qtd: 8, custo: 60, preco: 150, valor_custo: 480, ultima_venda: null, margem_pct: 60, desconto_maximo_pct: 38.5, clientes_da_marca: 12 },
      { id: "2", nome: "Body", sku: "B", marca: "X", categoria: null, qtd: 3, custo: 40, preco: 55, valor_custo: 120, ultima_venda: null, margem_pct: 27, desconto_maximo_pct: 0, clientes_da_marca: 0 },
    ] }), 30);
    expect(s.find((x) => x.id === "parado")!.detail).toMatch(/38,5%/);
    expect(s.map((x) => x.id)).toContain("sem-margem");
  });
  it("tráfego com ROAS abaixo do equilíbrio é sinalizado", () => {
    const s = buildWeeklySuggestions(radar({ trafego_abaixo_equilibrio: [{ name: "Meta Natal", gasto: 1000, receita: 2500 }] }), 30);
    expect(s.map((x) => x.id)).toContain("ads-Meta Natal");
  });
});

describe("prompt do estúdio", () => {
  it("campanha encerrada não leva condições comerciais ao prompt", () => {
    const p = buildUserPrompt({ kind: "copy_instagram" }, { orgName: "B", today: "2026-11-30", guidelines: null, assets: [], product: null, brand: null,
      campaign: { name: "Black Friday", objective: null, starts_on: "2026-11-20", ends_on: "2026-11-29", audience: null, conditions: "30% OFF em tudo", max_discount_pct: 30, vigente: false }, activeConditions: [] });
    expect(p).toMatch(/ENCERRADA/);
    expect(p).not.toMatch(/30% OFF/);
    expect(p).toMatch(/Nenhuma condição promocional vigente/);
  });
});

describe("radar: caixa", () => {
  it("caixa zero (sem lançamentos) não dispara alerta de caixa negativo; negativo dispara", () => {
    expect(buildWeeklySuggestions(radar({ caixa_30d: 0 }), 30).map((x) => x.id)).not.toContain("caixa");
    expect(buildWeeklySuggestions(radar({ caixa_30d: -1 }), 30).map((x) => x.id)).toContain("caixa");
  });
});
