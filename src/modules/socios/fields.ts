import type { PField } from "@/modules/socios/ui/form";

export const MOVEMENT_KIND: Record<string, string> = {
  aporte: "Aporte de capital", retirada: "Retirada", pro_labore: "Pró-labore", distribuicao: "Distribuição de lucros",
  emprestimo_socio: "Empréstimo do sócio à empresa", devolucao_emprestimo: "Devolução de empréstimo ao sócio",
};
export const MOVEMENT_IN = new Set(["aporte", "emprestimo_socio"]);
export const ASSET_CATEGORY: Record<string, string> = {
  imovel: "Imóvel", veiculo: "Veículo", equipamento: "Equipamento", mobiliario: "Mobiliário", benfeitoria: "Benfeitoria/obra", tecnologia: "Tecnologia",
  marca: "Marca e intangíveis", aplicacao: "Aplicação financeira", outro: "Outro",
};
export const PERSPECTIVE: Record<string, string> = { financeira: "Financeira", clientes: "Clientes", processos: "Processos internos", pessoas: "Pessoas e aprendizado" };
export const GOAL_METRIC: Record<string, string> = {
  faturamento: "Faturamento consolidado", resultado_operacional: "Resultado operacional", margem_operacional: "Margem operacional (%)",
  ticket_medio: "Ticket médio", pedidos_online: "Pedidos online", manual: "Outra (valor manual)",
};
export const KPI_SOURCE: Record<string, string> = { ...GOAL_METRIC, capital_de_giro: "Capital de giro", endividamento: "Endividamento (% dos ativos)", manual: "Manual (lançado mês a mês)" };
export const PLAN_STATUS: Record<string, string> = { planejado: "Planejado", em_andamento: "Em andamento", concluido: "Concluído", cancelado: "Cancelado" };
export const PROJECT_STATUS: Record<string, string> = { ideia: "Ideia", planejado: "Planejado", em_andamento: "Em andamento", concluido: "Concluído", cancelado: "Cancelado" };
export const SWOT: Record<string, string> = { forca: "Forças", fraqueza: "Fraquezas", oportunidade: "Oportunidades", ameaca: "Ameaças" };
export const OUTCOME: Record<string, string> = { pendente: "Aguardando avaliação", acertou: "Acertou", parcial: "Parcialmente", errou: "Não deu certo" };
export const GOAL_STATUS: Record<string, string> = { ativa: "Ativa", atingida: "Atingida", nao_atingida: "Não atingida", cancelada: "Cancelada" };
const UNIT: [string, string][] = [["moeda", "R$"], ["percentual", "%"], ["numero", "Número"]];
const opts = (m: Record<string, string>): [string, string][] => Object.entries(m);

export type Opts = { partners?: [string, string][]; owners?: [string, string][]; accounts?: [string, string][]; objectives?: [string, string][]; stages?: [string, string][]; simulations?: [string, string][] };

export function fieldsFor(kind: string, o: Opts = {}): PField[] {
  switch (kind) {
    case "partner": return [
      { name: "name", label: "Nome", span: 2 }, { name: "share_pct", label: "Participação (%)", type: "number" }, { name: "joined_on", label: "Entrada na sociedade", type: "date" },
      { name: "user_id", label: "Usuário na plataforma", type: "select", options: o.owners ?? [], allowEmpty: true, hint: "Opcional: só proprietários." },
      { name: "active", label: "Sócio ativo", type: "checkbox" }, { name: "notes", label: "Observações", type: "textarea" }];
    case "movement": return [
      { name: "partner_id", label: "Sócio", type: "select", options: o.partners ?? [] }, { name: "kind", label: "Tipo", type: "select", options: opts(MOVEMENT_KIND) },
      { name: "amount", label: "Valor (R$)", type: "money" }, { name: "movement_date", label: "Data", type: "date" },
      { name: "description", label: "Descrição", type: "textarea", rows: 2 },
      { name: "create_entry", label: "Lançar também no Financeiro", type: "checkbox", hint: "Cria o título em categoria própria de sócios, fora das despesas operacionais (o pró-labore fica identificado para ser separado no painel)." },
      { name: "paid", label: "Já foi pago/recebido", type: "checkbox" },
      { name: "account_id", label: "Conta (se já pago)", type: "select", options: o.accounts ?? [], allowEmpty: true }];
    case "movementEdit": return [{ name: "movement_date", label: "Data", type: "date" }, { name: "description", label: "Descrição", type: "textarea", rows: 2 }];
    case "asset": return [
      { name: "name", label: "Bem", span: 2 }, { name: "category", label: "Categoria", type: "select", options: opts(ASSET_CATEGORY) },
      { name: "current_value", label: "Valor atual (R$)", type: "money" }, { name: "valued_on", label: "Avaliado em", type: "date" },
      { name: "acquired_on", label: "Aquisição", type: "date" }, { name: "acquisition_value", label: "Valor de aquisição (R$)", type: "money" },
      { name: "active", label: "Ainda pertence à empresa", type: "checkbox" }, { name: "notes", label: "Observações", type: "textarea" }];
    case "objective": return [
      { name: "title", label: "Objetivo estratégico", span: 2 }, { name: "perspective", label: "Perspectiva", type: "select", options: opts(PERSPECTIVE) },
      { name: "year", label: "Ano", type: "number" }, { name: "status", label: "Situação", type: "select", options: [["ativo", "Ativo"], ["concluido", "Concluído"], ["cancelado", "Cancelado"]] },
      { name: "description", label: "Descrição", type: "textarea" }];
    case "goal": return [
      { name: "title", label: "Meta", span: 2 }, { name: "period_type", label: "Período", type: "select", options: [["anual", "Anual"], ["trimestral", "Trimestral"], ["mensal", "Mensal"]] },
      { name: "period", label: "Mês de referência", type: "month", hint: "Na meta anual vale o ano; na trimestral, o trimestre que contém o mês." },
      { name: "metric", label: "Indicador", type: "select", options: opts(GOAL_METRIC), hint: "Exceto “Outra”, o realizado é calculado com os dados da empresa." },
      { name: "target_value", label: "Meta (valor)", type: "number" }, { name: "unit", label: "Unidade (só para “Outra”)", type: "select", options: UNIT },
      { name: "manual_value", label: "Realizado (só para “Outra”)", type: "number" }, { name: "objective_id", label: "Objetivo", type: "select", options: o.objectives ?? [], allowEmpty: true },
      { name: "status", label: "Situação", type: "select", options: opts(GOAL_STATUS) }];
    case "kpi": return [
      { name: "name", label: "Indicador-chave", span: 2 }, { name: "source", label: "Fonte", type: "select", options: opts(KPI_SOURCE) },
      { name: "unit", label: "Unidade (só para manual)", type: "select", options: UNIT }, { name: "target", label: "Meta", type: "number" },
      { name: "direction", label: "Melhor quando", type: "select", options: [["maior", "Maior"], ["menor", "Menor"]] },
      { name: "objective_id", label: "Objetivo", type: "select", options: o.objectives ?? [], allowEmpty: true }, { name: "active", label: "Ativo", type: "checkbox" },
      { name: "description", label: "Como medir / observações", type: "textarea", rows: 2 }];
    case "kpiValue": return [{ name: "month", label: "Mês", type: "month" }, { name: "value", label: "Valor", type: "number" }, { name: "note", label: "Observação", span: 2 }];
    case "plan": return [
      { name: "title", label: "O quê (ação)", span: 2 }, { name: "why", label: "Por quê", type: "textarea", rows: 2 }, { name: "where_txt", label: "Onde" },
      { name: "due_on", label: "Quando (prazo)", type: "date" }, { name: "who", label: "Quem" }, { name: "how_much", label: "Quanto (R$)", type: "money" },
      { name: "how", label: "Como", type: "textarea", rows: 2 }, { name: "objective_id", label: "Objetivo", type: "select", options: o.objectives ?? [], allowEmpty: true },
      { name: "status", label: "Situação", type: "select", options: opts(PLAN_STATUS) }, { name: "progress", label: "Progresso (%)", type: "number" }];
    case "swot": return [
      { name: "quadrant", label: "Quadrante", type: "select", options: opts(SWOT) }, { name: "impact", label: "Impacto (1 a 5)", type: "select", options: [["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"], ["5", "5"]] },
      { name: "text", label: "Descrição", type: "textarea", rows: 2 }, { name: "analysis", label: "Análise", hint: "Agrupe por análise, ex.: “2027” ou “Nova unidade”." }];
    case "project": return [
      { name: "title", label: "Projeto", span: 2 }, { name: "kind", label: "Tipo", type: "select", options: [["crescimento", "Crescimento"], ["expansao", "Expansão"]] },
      { name: "status", label: "Situação", type: "select", options: opts(PROJECT_STATUS) }, { name: "investment_estimate", label: "Investimento estimado (R$)", type: "money" },
      { name: "expected_monthly_revenue", label: "Faturamento mensal esperado (R$)", type: "money" }, { name: "expected_margin_pct", label: "Margem esperada (%)", type: "number" },
      { name: "stage_id", label: "Etapa da jornada", type: "select", options: o.stages ?? [], allowEmpty: true }, { name: "start_on", label: "Início", type: "date" },
      { name: "due_on", label: "Conclusão prevista", type: "date" }, { name: "simulation_id", label: "Simulação de apoio", type: "select", options: o.simulations ?? [], allowEmpty: true },
      { name: "description", label: "Descrição", type: "textarea" }];
    case "stage": return [
      { name: "name", label: "Nome da etapa" }, { name: "position", label: "Ordem", type: "number" }, { name: "revenue_target", label: "Faturamento mensal (R$)", type: "money" },
      { name: "margin_target_pct", label: "Rentabilidade: margem operacional (%)", type: "number" }, { name: "stock_target", label: "Estoque a custo (R$)", type: "money" },
      { name: "working_capital_target", label: "Capital de giro (R$)", type: "money" }, { name: "capacity_target", label: "Capacidade de atendimento (atendimentos/mês)", type: "number" },
      { name: "team_target", label: "Equipe (pessoas)", type: "number" }, { name: "marketing_target", label: "Investimento em marketing (R$/mês)", type: "money" },
      { name: "reached_on", label: "Etapa alcançada em", type: "date" }, { name: "notes", label: "O que precisa estar pronto nesta etapa", type: "textarea" }];
    case "decision": return [
      { name: "title", label: "Decisão", span: 2 }, { name: "decided_on", label: "Data", type: "date" }, { name: "review_on", label: "Prazo de avaliação", type: "date" },
      { name: "context", label: "Contexto", type: "textarea" }, { name: "justification", label: "Justificativa", type: "textarea" }, { name: "data_used", label: "Dados utilizados", type: "textarea" },
      { name: "investment", label: "Investimento envolvido (R$)", type: "money" }, { name: "tags", label: "Etiquetas", placeholder: "estoque, marketing" },
      { name: "risks", label: "Riscos", type: "textarea" }, { name: "expected_result", label: "Resultado esperado", type: "textarea" }];
    case "review": return [{ name: "outcome", label: "Avaliação", type: "select", options: opts(OUTCOME) }, { name: "actual_result", label: "Resultado efetivo", type: "textarea", rows: 4 }];
    default: return [];
  }
}

export const FORM_TITLE: Record<string, string> = {
  partner: "Sócio", movement: "Movimentação de sócio", movementEdit: "Editar movimentação", asset: "Bem do patrimônio", objective: "Objetivo estratégico", goal: "Meta",
  kpi: "Indicador-chave", kpiValue: "Valor do indicador", plan: "Plano de ação (5W2H)", swot: "Item da análise SWOT", project: "Projeto", stage: "Etapa da jornada",
  decision: "Decisão", review: "Avaliar decisão", simulation: "Nova simulação",
};
