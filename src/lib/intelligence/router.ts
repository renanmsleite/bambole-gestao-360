// Roteia uma pergunta do assistente global para o especialista e os pacotes de dados certos (regras, sem IA).
import { SPECIALIST_BY_ID, type Scope, type SpecialistId } from "./specialists";

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

type Rule = { re: RegExp; specialist: SpecialistId; scopes: Scope[]; weight?: number };
const RULES: Rule[] = [
  { re: /\b(vender hoje|meta do dia|vender por dia|quanto (preciso|falta) vender|ritmo da meta)\b/, specialist: "diretor_comercial", scopes: ["metas", "comercial"], weight: 3 },
  { re: /\bdesconto\b/, specialist: "diretor_comercial", scopes: ["estoque", "comercial"], weight: 3 },
  { re: /\b(vendedor|vendedora|ticket|conversao|atendimento)/, specialist: "diretor_comercial", scopes: ["comercial"] },
  { re: /\bfornecedor/, specialist: "estoque_compras", scopes: ["compras"], weight: 3 },
  { re: /\b(investir em mercadoria|comprar mercadoria|open to buy|otb|repor|reposicao|pedido de compra)/, specialist: "estoque_compras", scopes: ["compras", "fluxo_caixa", "estoque"], weight: 3 },
  { re: /\b(parad|encalh|estoque|ruptura|giro|cobertura)/, specialist: "estoque_compras", scopes: ["estoque"], weight: 2 },
  { re: /\b(marca|marcas).*\b(lucro|margem|rentab)|\b(lucro|margem|rentab).*\bmarca/, specialist: "analista_dados", scopes: ["comercial", "estoque"], weight: 4 },
  { re: /\b(rentabilidade|roas|retorno).*\bcampanha|\bcampanha.*\b(rentab|retorno|roas|resultado)|\b(anuncio|trafego|meta ads|impulsion)/, specialist: "trafego_pago", scopes: ["marketing"], weight: 4 },
  { re: /\b(campanha|acao de marketing|post|conteudo|instagram|grupo vip|vitrine)/, specialist: "diretor_marketing", scopes: ["marketing", "estoque"], weight: 2 },
  { re: /\b(cliente|clientes|recompra|reativ|fideli|aniversari)/, specialist: "crm", scopes: ["crm"], weight: 2 },
  { re: /\b(caixa|financeir|30 dias|fluxo|pagar|receber|divida|emprestimo|juros|capital de giro|inadimpl)/, specialist: "diretor_financeiro", scopes: ["financeiro", "fluxo_caixa"], weight: 2 },
  { re: /\b(tarefa|delegar|prioridade do dia|agenda|produtividade|rotina|checklist)/, specialist: "produtividade", scopes: ["agenda", "equipe"], weight: 3 },
  { re: /\b(equipe|colaborador|funcionari|escala|folga|comiss)/, specialist: "produtividade", scopes: ["equipe"], weight: 1 },
  { re: /\b(expans|nova unidade|segunda loja|filial|financiamento|ampliar|ampliacao)/, specialist: "expansao", scopes: ["socios", "financeiro"], weight: 3 },
  { re: /\b(r\$ ?\d+ ?mil|\d+ ?mil (neste|no|este) mes|atingir|bater a meta|crescer|estrategi)/, specialist: "ceo", scopes: ["comercial", "metas", "marketing", "crm"], weight: 2 },
  { re: /\b(tamanho|idade|grade|enxoval|estacao|colecao|bebe|menina|menino)/, specialist: "varejo_infantil", scopes: ["comercial", "estoque"], weight: 1 },
  { re: /\b(online|site|e-?commerce|loja virtual|tray|carrinho)/, specialist: "trafego_pago", scopes: ["ecommerce"], weight: 1 },
  { re: /\bwhatsapp\b/, specialist: "crm", scopes: ["whatsapp"], weight: 1 },
  { re: /\b(tendencia|comparar|comparacao|indicador|dados|relatorio|evolucao)/, specialist: "analista_dados", scopes: ["comercial"], weight: 1 },
];

export const MAX_SCOPES = 5;

/** Especialista mais aderente e pacotes necessários (escopos da regra primeiro, depois os padrões do especialista). */
export function routeQuestion(question: string, forced?: SpecialistId | null): { specialist: SpecialistId; scopes: Scope[]; matched: boolean } {
  const q = norm(question);
  const score = new Map<SpecialistId, number>();
  const ruleScopes: Scope[] = [];
  for (const r of RULES) if (r.re.test(q)) { score.set(r.specialist, (score.get(r.specialist) ?? 0) + (r.weight ?? 1)); ruleScopes.push(...r.scopes); }
  const best = [...score.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const specialist = forced ?? best ?? "ceo";
  const scopes = [...new Set<Scope>([...ruleScopes, ...SPECIALIST_BY_ID[specialist].scopes, "alertas"])].slice(0, MAX_SCOPES);
  if (!scopes.includes("alertas") && scopes.length >= MAX_SCOPES) scopes[MAX_SCOPES - 1] = "alertas";
  return { specialist, scopes, matched: Boolean(best) };
}
