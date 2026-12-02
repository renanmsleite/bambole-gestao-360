import { describe, it, expect } from "vitest";
import { routeQuestion, MAX_SCOPES } from "@/lib/intelligence/router";
import { SPECIALISTS, allowedScopes, SCOPE_PERMISSION } from "@/lib/intelligence/specialists";
import { sanitize, compactJson, maskName } from "@/lib/intelligence/sanitize";
import { extractTasks, parseCouncil, estimateCostUsd, specialistSystem, BASE_RULES } from "@/lib/intelligence/prompts";
import { COUNCIL_PROBLEMS, councilScopes } from "@/lib/intelligence/problems";

describe("especialistas", () => {
  it("são 11, cada um com instruções e escopos válidos", () => {
    expect(SPECIALISTS).toHaveLength(11);
    for (const s of SPECIALISTS) {
      expect(s.instructions.length).toBeGreaterThan(100);
      for (const sc of s.scopes) expect(sc in SCOPE_PERMISSION).toBe(true);
      expect(specialistSystem(s.id)).toContain(s.name);
    }
    expect(BASE_RULES).toMatch(/Nunca invente/);
    expect(BASE_RULES).toMatch(/\[Fato\].*\[Estimativa\].*\[Hipótese\].*\[Recomendação\]/s);
  });

  it("escopos sem permissão ficam de fora (alertas sempre entram; o banco filtra por módulo)", () => {
    const r = allowedScopes(["financeiro", "comercial", "alertas", "socios"], (p) => p === "comercial");
    expect(r.allowed).toEqual(["comercial", "alertas"]);
    expect(r.denied).toEqual(["financeiro", "socios"]);
  });
});

describe("roteador do assistente global", () => {
  const cases: [string, string, string[]][] = [
    ["Quanto preciso vender hoje?", "diretor_comercial", ["metas"]],
    ["Qual fornecedor devo priorizar?", "estoque_compras", ["compras"]],
    ["Quanto posso investir em mercadorias?", "estoque_compras", ["compras", "fluxo_caixa"]],
    ["Qual marca está gerando mais lucro?", "analista_dados", ["comercial", "estoque"]],
    ["Quais produtos estão parados?", "estoque_compras", ["estoque"]],
    ["Qual campanha devo realizar nesta semana?", "diretor_marketing", ["marketing"]],
    ["Quais clientes devo contatar?", "crm", ["crm"]],
    ["Qual é o desconto máximo que posso oferecer?", "diretor_comercial", ["estoque"]],
    ["Como atingir R$ 100 mil neste mês?", "ceo", ["comercial", "metas"]],
    ["Qual será minha situação financeira daqui a 30 dias?", "diretor_financeiro", ["fluxo_caixa"]],
    ["Quais tarefas devo delegar?", "produtividade", ["agenda"]],
    ["Qual foi a rentabilidade da última campanha?", "trafego_pago", ["marketing"]],
  ];
  it.each(cases)("%s → %s", (q, sp, scopes) => {
    const r = routeQuestion(q);
    expect(r.specialist).toBe(sp);
    for (const s of scopes) expect(r.scopes).toContain(s);
    expect(r.scopes).toContain("alertas");
    expect(r.scopes.length).toBeLessThanOrEqual(MAX_SCOPES);
  });
  it("pergunta genérica vai para o CEO; especialista escolhido prevalece", () => {
    expect(routeQuestion("Bom dia, o que você acha?").specialist).toBe("ceo");
    expect(routeQuestion("Quais clientes devo contatar?", "diretor_financeiro").specialist).toBe("diretor_financeiro");
  });
});

describe("minimização de dados", () => {
  it("remove contatos, documentos, segredos e ids; mascara nomes quando pedido", () => {
    const out = sanitize({ id: "x", customer_id: "y", name: "Mariana Souza Lima", phone: "1699999", email: "a@b", cpf: "1", total: "1234.567", api_key: "k",
      itens: [{ nome: "Ana Paula Reis", cidade: "Jaboticabal" }] }, { maskNames: true }) as Record<string, unknown>;
    expect(out).toEqual({ name: "Mariana L.", total: 1234.57, itens: [{ nome: "Ana R.", cidade: "Jaboticabal" }] });
    expect(maskName("Bia")).toBe("Bia");
  });
  it("corta listas longas e respeita o limite de caracteres", () => {
    const big = { lista: Array.from({ length: 200 }, (_, i) => ({ produto: `Produto ${i}`, descricao: "x".repeat(200) })) };
    const s = compactJson(big, 3000);
    expect(s.length).toBeLessThanOrEqual(3020);
    expect(s).toContain("itens omitidos");
  });
});

describe("respostas da IA", () => {
  it("extrai tarefas sugeridas e as valida", () => {
    const r = extractTasks('Faça X.\n```tarefas\n[{"titulo":"Ligar para a Fornecedora A","prioridade":"alta","prazo_dias":2,"area":"compras"},{"titulo":"x"},{"titulo":"Revisar vitrine","prioridade":"nada"}]\n```');
    expect(r.text).toBe("Faça X.");
    expect(r.tasks).toEqual([{ titulo: "Ligar para a Fornecedora A", prioridade: "alta", prazo_dias: 2, area: "compras" },
      { titulo: "Revisar vitrine", prioridade: "media", prazo_dias: null, area: null }]);
    expect(extractTasks("sem bloco").tasks).toEqual([]);
    expect(extractTasks("```tarefas\nnão é json```").tasks).toEqual([]);
  });
  it("lê a resposta do conselho mesmo com texto em volta e campos faltando", () => {
    const c = parseCouncil('Segue:\n{"diagnostico":"Caixa curto","riscos":[{"texto":"Atrasar fornecedor","probabilidade":"alta"}],"plano_acao":[{"acao":"Renegociar","prazo_dias":"5"}]} fim');
    expect(c!.diagnostico).toBe("Caixa curto");
    expect(c!.riscos[0]).toEqual({ texto: "Atrasar fornecedor", probabilidade: "alta", impacto: "medio" });
    expect(c!.plano_acao[0]!.prazo_dias).toBe(5);
    expect(c!.indicadores).toEqual([]);
    expect(parseCouncil("não sei")).toBeNull();
  });
  it("custo estimado pelos tokens", () => {
    expect(estimateCostUsd({ input_tokens: 10000, output_tokens: 1000 }, 3, 15)).toBeCloseTo(0.045, 6);
  });
});

describe("conselho", () => {
  it("cada problema convoca especialistas existentes e os pacotes ficam limitados", () => {
    for (const p of COUNCIL_PROBLEMS) {
      expect(p.specialists.length).toBeGreaterThanOrEqual(3);
      const sc = councilScopes(p.specialists);
      expect(sc).toContain("alertas");
      expect(sc.length).toBeLessThanOrEqual(7);
    }
  });
});
