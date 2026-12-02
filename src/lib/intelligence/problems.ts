// Problemas empresariais do Conselho Estratégico e os especialistas convocados para cada um.
import { SPECIALIST_BY_ID, type Scope, type SpecialistId } from "./specialists";

export type CouncilProblem = { key: string; label: string; description: string; specialists: SpecialistId[] };

export const COUNCIL_PROBLEMS: CouncilProblem[] = [
  { key: "meta_mes", label: "Faturamento abaixo da meta", description: "O mês não vai fechar na meta no ritmo atual.", specialists: ["ceo", "diretor_comercial", "diretor_marketing", "crm"] },
  { key: "caixa", label: "Caixa apertado", description: "Falta de caixa ou vencimentos concentrados nas próximas semanas.", specialists: ["diretor_financeiro", "estoque_compras", "diretor_comercial"] },
  { key: "margem", label: "Margem baixa", description: "Vendas acontecem, mas sobra pouco.", specialists: ["diretor_financeiro", "diretor_comercial", "analista_dados", "estoque_compras"] },
  { key: "estoque_parado", label: "Estoque parado ou excessivo", description: "Capital preso em peças que não giram.", specialists: ["estoque_compras", "diretor_marketing", "varejo_infantil", "diretor_financeiro"] },
  { key: "compras_colecao", label: "Planejar compras da próxima coleção", description: "Quanto, de quem e o que comprar sem estrangular o caixa.", specialists: ["estoque_compras", "diretor_financeiro", "varejo_infantil", "analista_dados"] },
  { key: "campanha", label: "Planejar campanha ou data comercial", description: "Escolher e estruturar a próxima campanha.", specialists: ["diretor_marketing", "trafego_pago", "crm", "estoque_compras"] },
  { key: "clientes", label: "Poucos clientes voltando", description: "Recompra baixa ou base de clientes esfriando.", specialists: ["crm", "varejo_infantil", "diretor_marketing", "analista_dados"] },
  { key: "online", label: "E-commerce e canais digitais fracos", description: "O site e as redes não convertem em venda.", specialists: ["trafego_pago", "diretor_marketing", "analista_dados"] },
  { key: "equipe", label: "Equipe sobrecarregada ou desalinhada", description: "Tarefas atrasando, proprietários fazendo tudo.", specialists: ["produtividade", "ceo", "diretor_comercial"] },
  { key: "expansao", label: "Avaliar expansão", description: "Ampliar, abrir unidade, contratar ou financiar.", specialists: ["expansao", "diretor_financeiro", "ceo", "varejo_infantil"] },
  { key: "personalizado", label: "Outro problema", description: "Descreva o problema com suas palavras.", specialists: ["ceo", "diretor_financeiro", "diretor_comercial"] },
];

export const PROBLEM_BY_KEY = Object.fromEntries(COUNCIL_PROBLEMS.map((p) => [p.key, p])) as Record<string, CouncilProblem>;

/** Pacotes de dados de uma reunião: união dos escopos dos especialistas, com limite. */
export function councilScopes(specialists: SpecialistId[], max = 7): Scope[] {
  const seen = new Set<Scope>(["alertas"]);
  for (let i = 0; seen.size < max && i < 4; i++) for (const id of specialists) { const sc = SPECIALIST_BY_ID[id].scopes[i]; if (sc && seen.size < max) seen.add(sc); }
  return [...seen];
}
