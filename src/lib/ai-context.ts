/** Resumo compacto da Central para a IA. Só contém o que o usuário já pode ver. */
import type { CommandCenterData } from "@/types/command-center";
import { computeGoalStatus } from "./goals";
import { formatBRL, formatDate, formatPercent, toNumber } from "./format";

export function buildAiContext(orgName: string, d: CommandCenterData): string {
  const lines: string[] = [`Empresa: ${orgName}. Hoje: ${formatDate(d.reference.today)} (fuso ${d.reference.timezone}).`];
  if (d.sales) {
    const g = computeGoalStatus({ goal: d.goal ? toNumber(d.goal.amount) : null, achieved: toNumber(d.sales.month),
      today: d.reference.today, monthStart: d.reference.month_start, weekdays: d.working_weekdays });
    lines.push(`Faturamento: hoje ${formatBRL(d.sales.today)}, semana ${formatBRL(d.sales.week)}, mês ${formatBRL(d.sales.month)} (${d.sales.month_count} vendas), ano ${formatBRL(d.sales.year)}.`);
    lines.push(d.goal ? `Meta do mês ${formatBRL(d.goal.amount)}; atingido ${formatPercent(g.progress)}; esperado até hoje ${formatPercent(g.expectedByNow)}; meta diária necessária ${g.dailyNeeded !== null ? formatBRL(g.dailyNeeded) : "—"}; projeção ${g.projection !== null ? formatBRL(g.projection) : "—"}.` : "Meta do mês: não cadastrada.");
    if (d.sales.by_channel.length) lines.push("Vendas por canal no período: " + d.sales.by_channel.map((c) => `${c.name} ${formatBRL(c.total)}`).join("; ") + ".");
    if (d.sales.by_brand.length) lines.push("Vendas por marca no período: " + d.sales.by_brand.slice(0, 10).map((b) => `${b.name} ${formatBRL(b.total)}`).join("; ") + ".");
    if (d.sales.by_seller.length) lines.push("Vendedores no período: " + d.sales.by_seller.map((s) => `${s.name} ${formatBRL(s.total)} (${s.count} vendas)`).join("; ") + ".");
    lines.push(`Faturamento últimos 12 meses: ` + d.sales.monthly_12.map((m) => `${m.month.slice(0, 7)} ${formatBRL(m.total)}`).join("; ") + ".");
  } else lines.push("Sem acesso aos dados de vendas.");
  if (d.finance) {
    const f = d.finance;
    lines.push(`Financeiro: saldo ${formatBRL(f.balance)}; a pagar ${formatBRL(f.payable_pending)} (próx. 7 dias ${formatBRL(f.payable_next7)}); em atraso ${formatBRL(f.overdue_total)} (${f.overdue_count}); a receber ${formatBRL(f.receivable_pending)}; recebíveis de cartão ${formatBRL(f.card_receivables)}; despesas operacionais do mês ${formatBRL(f.expenses_month)}; taxas de cartão do mês ${formatBRL(f.card_fees_month)}.`);
  } else lines.push("Sem acesso aos dados financeiros.");
  if (d.stock) lines.push(`Estoque: custo ${formatBRL(d.stock.cost)}, venda ${formatBRL(d.stock.sale)}, ${d.stock.skus} SKUs.`);
  if (d.customers) lines.push(`Clientes ativos (${d.customers.active_days} dias): ${d.customers.active} de ${d.customers.total}.`);
  if (d.campaigns) lines.push(`Campanhas ativas: ${d.campaigns.map((c) => c.name).join(", ") || "nenhuma"}.`);
  lines.push(`Tarefas prioritárias abertas: ${d.tasks.length}.`);
  return lines.join("\n");
}

export const AI_SYSTEM_PROMPT = `Você é a Inteligência Bambolê, consultora estratégica da Bambolê, loja de moda infantil (prematuro ao 18/20) no Complexo Terraço, em Jaboticabal-SP, com loja física, WhatsApp, Grupo VIP, Instagram @voudebambole e e-commerce voudebambole.com.br.
Objetivo estratégico: chegar a R$ 100 mil/mês de faturamento, depois R$ 200 mil e R$ 300 mil, com rentabilidade.
Regras:
- Responda em português do Brasil, direto e honesto, sem bajulação. Aponte riscos, premissas fracas e custos de oportunidade.
- Use APENAS os dados fornecidos no contexto. Se um dado não existir, diga que ele não está registrado e o que precisaria ser lançado. Nunca invente números.
- Formate valores em R$ e datas em DD/MM/AAAA.
- Termine recomendações com um plano de ação priorizado e curto.
- Você não executa ações no sistema; apenas analisa e recomenda.`;
