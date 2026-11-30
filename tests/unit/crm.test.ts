import { describe, it, expect } from "vitest";
import { buildCustomerPreview, contactAllowed, defaultMessage, matchSegment, waLink, waPhone, type StatRow } from "@/lib/crm";

describe("WhatsApp por link", () => {
  it("normaliza telefones brasileiros", () => {
    expect(waPhone("(16) 99999-0001")).toBe("5516999990001");
    expect(waPhone("5516999990001")).toBe("5516999990001");
    expect(waPhone("1234")).toBeNull();
  });
  it("gera wa.me com texto codificado e nada é enviado", () => {
    expect(waLink("16 3202-0000", "Oi, Maria!")).toBe("https://wa.me/551632020000?text=Oi%2C%20Maria!");
    expect(waLink(null, "x")).toBeNull();
  });
});

describe("consentimento", () => {
  it("ofertas exigem consentimento de marketing no canal; pós-venda não", () => {
    expect(contactAllowed("novidades", null).ok).toBe(false);
    expect(contactAllowed("agradecimento", null).ok).toBe(true);
    expect(contactAllowed("novidades", { "whatsapp:marketing": { granted: true } }).ok).toBe(true);
    expect(contactAllowed("reativacao", { "whatsapp:marketing": { granted: false } }).reason).toMatch(/recusou/);
    expect(contactAllowed("satisfacao", { "whatsapp:pesquisa": { granted: false } }).ok).toBe(false);
  });
});

describe("mensagens-base", () => {
  it("usam o primeiro nome e só citam produtos informados, sem preço nem desconto", () => {
    const m = defaultMessage("upgrade", "Maria Souza", "Bambolê", [{ nome: "Body Kyly", tamanho: "M" }]);
    expect(m).toContain("Oi, Maria!");
    expect(m).toContain("Body Kyly (tam. M)");
    expect(m).not.toMatch(/R\$|%/);
  });
});

describe("importação de clientes", () => {
  it("valida, normaliza e deduplica dentro do arquivo; consentimento vazio não vira sim", () => {
    const r = buildCustomerPreview([
      { nome: "Maria", telefone: "(16) 99999-0001", aceita_whatsapp: "Sim", marcas: "Kyly; Brandili", tamanhos: "p, 4" },
      { nome: "Maria 2", celular: "16999990001" },
      { nome: "", telefone: "16 98888-0000" },
      { cliente: "Joana", email: "JOANA@X.COM", data_cadastro: "15/03/2025" },
      { nome: "Ana", telefone: "123" },
      { nome: "Bia", telefone: "16977770000", aceita_whatsapp: "talvez" },
    ]);
    expect(r.summary).toEqual({ ok: 3, erro: 2, duplicado: 1 });
    expect(r.rows[0]!.data).toMatchObject({ consent: "true", brands: ["Kyly", "Brandili"], sizes: ["P", "4"] });
    expect(r.rows[3]!.data).toMatchObject({ email: "joana@x.com", registered_on: "2025-03-15" });
    expect(r.rows[5]!.data!.consent).toBeUndefined();
    expect(r.rows[5]!.warnings.join()).toMatch(/não reconhecido/);
  });
});

describe("segmentos personalizados", () => {
  const base: StatRow = { customer_id: "1", name: "Maria", phone: null, email: null, city: "Jaboticabal", marketing_consent: true, orders: 3, total_spent: "850.00", days_since: 75,
    top_brands: [{ id: "b1", nome: "Kyly" }], top_sizes: [{ nome: "4" }], top_categories: [{ nome: "Pijamas" }], preferred_channel: "Loja física", rfm_segment: "Em risco",
    segments: ["recorrentes", "inativos_60"], usual_sizes: ["6"] };
  it("combina regras de marca, tamanho (comprado ou declarado), cidade, gasto, dias e consentimento", () => {
    expect(matchSegment(base, { brand_id: "b1", size: "6", city: "jaboticabal", min_spent: 500, min_days: 60, consent: true })).toBe(true);
    expect(matchSegment(base, { max_days: 60 })).toBe(false);
    expect(matchSegment(base, { auto: "vip" })).toBe(false);
    expect(matchSegment({ ...base, marketing_consent: false }, { consent: true })).toBe(false);
    expect(matchSegment({ ...base, days_since: null }, { min_days: 30 })).toBe(false);
  });
});
