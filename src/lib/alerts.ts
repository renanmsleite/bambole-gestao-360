/** Alertas estratégicos derivados exclusivamente de dados reais da Central. */
import type { CommandCenterData } from "@/types/command-center";
import type { GoalStatus } from "./goals";
import { formatBRL, formatPercent, toNumber } from "./format";

export type AlertLevel = "critico" | "atencao" | "info";
export interface StrategicAlert { id: string; level: AlertLevel; title: string; detail: string; href?: string }

export function buildAlerts(d: CommandCenterData, goal: GoalStatus): StrategicAlert[] {
  const alerts: StrategicAlert[] = [];
  const f = d.finance;

  if (f) {
    const overdue = toNumber(f.overdue_total);
    if (overdue > 0) {
      alerts.push({ id: "overdue", level: "critico", title: `${f.overdue_count} conta(s) em atraso`,
        detail: `${formatBRL(overdue)} vencidos e não pagos. Juros e multas corroem a margem.`, href: "/financeiro" });
    }
    const next7 = toNumber(f.payable_next7);
    const balance = toNumber(f.balance);
    if (next7 > 0 && next7 > balance) {
      alerts.push({ id: "cash", level: "critico", title: "Caixa insuficiente para os próximos 7 dias",
        detail: `Vencem ${formatBRL(next7)} e o saldo é ${formatBRL(balance)}. Antecipe recebíveis ou renegocie.`, href: "/financeiro" });
    }
    if (f.card_overdue_count > 0) {
      alerts.push({ id: "card-reconcile", level: "atencao", title: `${f.card_overdue_count} recebível(is) de cartão aguardando conciliação`,
        detail: "A data prevista já passou. Confirme o crédito no extrato e dê baixa para o saldo ficar correto.", href: "/financeiro" });
    }
  }

  if (d.sales) {
    if (goal.pace === "sem_meta") {
      alerts.push({ id: "no-goal", level: "atencao", title: "Meta do mês não cadastrada",
        detail: "Sem meta, a Central não calcula ritmo nem meta diária. Cadastre em Configurações › Metas.", href: "/configuracoes/metas" });
    } else if (goal.pace === "abaixo" && goal.workingDaysElapsed > 0) {
      alerts.push({ id: "pace", level: "atencao", title: "Faturamento abaixo do ritmo da meta",
        detail: `Atingido ${formatPercent(goal.progress)} contra ${formatPercent(goal.expectedByNow)} esperado até aqui. Necessário ${goal.dailyNeeded !== null ? formatBRL(goal.dailyNeeded) : "—"} por dia útil.` });
    }
    const coverage = d.sales.cogs_coverage === null ? null : toNumber(d.sales.cogs_coverage);
    if (d.sales.month_count > 0 && coverage !== null && coverage < 80) {
      alerts.push({ id: "cogs", level: "info", title: "Custo das mercadorias incompleto",
        detail: `Apenas ${coverage.toLocaleString("pt-BR")}% do valor vendido no mês tem custo informado. O resultado operacional fica superestimado.` });
    }
  }

  if (d.stock && d.stock.low > 0) {
    alerts.push({ id: "low-stock", level: "atencao", title: `${d.stock.low} item(ns) abaixo do estoque mínimo`, detail: "Avalie reposição com os fornecedores.", href: "/estoque" });
  }

  const urgent = d.tasks.filter((t) => t.priority === "urgente").length;
  if (urgent > 0) {
    alerts.push({ id: "urgent-tasks", level: "atencao", title: `${urgent} tarefa(s) urgente(s) em aberto`, detail: "Veja a lista de tarefas prioritárias abaixo." });
  }

  const order: Record<AlertLevel, number> = { critico: 0, atencao: 1, info: 2 };
  return alerts.sort((a, b) => order[a.level] - order[b.level]);
}
