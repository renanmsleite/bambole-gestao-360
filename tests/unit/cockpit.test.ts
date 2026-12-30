import { describe, it, expect } from "vitest";
import { isAdLead, kommoBase, leadRow, stageRows, taskRow, waitingStageIds, KOMMO_WON } from "@/lib/integrations/kommo";
import { metaInsightRow } from "@/lib/integrations/normalize";
import { isEndingSoon, isStale, staleFullGrid, type StockVariant } from "@/modules/cockpit/stock";
import { MAIN_NAV, HIDDEN_SCREENS, MODULES, SETTINGS_NAV } from "@/lib/modules";
import { MARKETING_NAV } from "@/modules/marketing/ui/nav";
import { CRM_NAV } from "@/modules/crm/nav";
import { AGENDA_NAV } from "@/modules/agenda/nav";
import { WA_NAV } from "@/modules/whatsapp/nav";

describe("Kommo", () => {
  it("normaliza o endereço da conta e recusa hosts estranhos", () => {
    expect(kommoBase("bambole")).toBe("https://bambole.kommo.com");
    expect(kommoBase("https://Bambole.kommo.com/leads/")).toBe("https://bambole.kommo.com");
    expect(kommoBase("evil.com")).toBeNull();
    expect(kommoBase("")).toBeNull();
  });
  it("etapas: entrada, aberta, ganha e perdida; aguardando = entrada + 1ª aberta de cada funil", () => {
    const rows = stageRows("o", [{ id: 1, name: "Vendas", _embedded: { statuses: [
      { id: 10, name: "Leads de entrada", type: 1, sort: 0 }, { id: 11, name: "Primeiro contato", sort: 10 }, { id: 12, name: "Negociação", sort: 20 },
      { id: KOMMO_WON, name: "Ganho", sort: 100 }, { id: 143, name: "Perdido", sort: 110 }] } }]);
    expect(rows.map((r) => r.kind)).toEqual(["entrada", "aberta", "aberta", "ganha", "perdida"]);
    expect([...waitingStageIds(rows, "")].sort()).toEqual([10, 11]);
    expect([...waitingStageIds(rows, "negociacao")]).toEqual([12]); // por nome, sem acento
  });
  it("lead e tarefa: preço nunca negativo, datas em ISO e responsável pelo nome", () => {
    const users = new Map([[7, "Ana"]]);
    const l = leadRow("o", { id: 5, name: "Maria", price: -3, status_id: KOMMO_WON, responsible_user_id: 7, closed_at: 1766000000, _embedded: { tags: [{ name: "Anúncio" }] } }, users);
    expect(l).toMatchObject({ price: 0, responsible_name: "Ana", tags: ["Anúncio"], closed_at_k: new Date(1766000000 * 1000).toISOString() });
    expect(taskRow("o", { id: 1, entity_type: "leads", entity_id: 5, task_type_id: 1 }, users)).toMatchObject({ lead_id: 5, task_type: "Follow-up" });
    expect(taskRow("o", { id: 2, entity_type: "contacts", entity_id: 9 }, users).lead_id).toBeNull();
  });
  it("venda atribuída a anúncio pela etiqueta (padrão ou configurada)", () => {
    expect(isAdLead(["Anúncio"], "")).toBe(true);
    expect(isAdLead(["indicação"], "")).toBe(false);
    expect(isAdLead(["campanha natal"], "campanha natal; reels")).toBe(true);
  });
  it("Meta Ads: conversas iniciadas; sem a ação = sem dado (null), não zero", () => {
    const base = { campaign_id: "1", date_start: "2026-12-01", spend: "10" };
    expect(metaInsightRow({ ...base, actions: [{ action_type: "onsite_conversion.messaging_conversation_started_7d", value: "12" }] })!.conversations).toBe(12);
    expect(metaInsightRow(base)!.conversations).toBeNull();
  });
});

describe("estoque crítico", () => {
  const v = (o: Partial<StockVariant>): StockVariant => ({ product_id: Math.random().toString(), name: "Vestido Flor", model_code: "VF1", size: "2", color: null, price: 100, promo_price: null,
    last_sale: null, qty: 1, min_qty: 0, sold_30: 0, sold_90: 0, age_days: 120, coverage_days: null, active: true, ...o });
  it("acabando: abaixo do mínimo ou cobertura curta com venda recente", () => {
    expect(isEndingSoon(v({ qty: 2, min_qty: 3 }))).toBe(true);
    expect(isEndingSoon(v({ qty: 5, sold_30: 10, coverage_days: 9 }))).toBe(true);
    expect(isEndingSoon(v({ qty: 5, sold_30: 0 }))).toBe(false); // não vende: não está "acabando"
    expect(isEndingSoon(v({ qty: 0, min_qty: 3 }))).toBe(false); // zerado não é exceção daqui
    expect(isStale(v({ qty: 3, age_days: 90 }), 60)).toBe(true);
  });
  it("encalhado só com grade cheia: modelo que vendeu algum tamanho ou ficou com grade quebrada não entra", () => {
    const full = [v({ size: "2" }), v({ size: "4" }), v({ size: "6", qty: 2 })];
    const out = staleFullGrid(full, 60);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ variants: 3, inStock: 3, qty: 4, value: 400, sizes: ["2", "4", "6"] });
    expect(staleFullGrid([v({ size: "2" }), v({ size: "4", sold_90: 1 })], 60)).toEqual([]); // vendeu
    expect(staleFullGrid([v({ size: "2" }), v({ size: "4", qty: 0 }), v({ size: "6", qty: 0 })], 60)).toEqual([]); // grade quebrada
    expect(staleFullGrid([v({ size: "2", age_days: 30 }), v({ size: "4", age_days: 30 })], 60)).toEqual([]); // recente
    expect(staleFullGrid([v({})], 60)).toEqual([]); // variação única não é "grade"
  });
});

describe("navegação", () => {
  it("menu principal: gestor financeiro + influencers + Configurações", () => {
    expect(MAIN_NAV.map((n) => n.label)).toEqual(["Início", "Vendas do dia", "Contas da loja", "Fornecedores", "Balanço", "Influencers"]);
    expect(SETTINGS_NAV.href).toBe("/configuracoes");
  });
  it("nenhum módulo foi removido do registro (só saiu do menu)", () => {
    for (const slug of ["central", "financeiro", "comercial", "marketing", "influencers", "clientes", "whatsapp", "estoque", "compras", "ecommerce", "agenda", "equipe", "biblioteca", "socios", "inteligencia", "relatorios", "configuracoes"])
      expect(MODULES.some((m) => m.slug === slug)).toBe(true);
  });
  it("telas ocultas saíram das abas e estão listadas no Arquivo", () => {
    const tabs = [...MARKETING_NAV, ...CRM_NAV, ...AGENDA_NAV, ...WA_NAV].map(([href]) => href as string);
    for (const h of ["/hoje", "/atendimento", "/conteudo", "/trafego", "/estoque-critico"]) expect(HIDDEN_SCREENS.some((s) => s.href === h)).toBe(true);
    for (const h of ["/marketing/concorrencia", "/marketing/identidade", "/clientes/segmentos", "/agenda/anotacoes", "/whatsapp/templates", "/whatsapp/respostas"]) {
      expect(tabs).not.toContain(h);
      expect(HIDDEN_SCREENS.some((s) => s.href === h)).toBe(true);
    }
  });
});
