import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { formatBRL, formatDate, todayISO, toNumber } from "@/lib/format";
import { rankObligations, type Obligation } from "@/lib/finance/intelligence";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Kpi, SectionTitle } from "@/modules/central/kpi";
import { DebtEvolutionChart, TwoSeriesBars } from "@/modules/financeiro/ui/charts";
import { NewDebtButton } from "@/modules/financeiro/ui/debt-dialog";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Endividamento" };
const KIND: Record<string, string> = { emprestimo: "Empréstimo", financiamento: "Financiamento", cartao: "Cartão", fornecedor: "Fornecedor", tributos: "Tributos", outro: "Outro" };

interface Overview {
  debts: { id: string; kind: string; creditor: string; description: string | null; principal: number; monthly_rate: number; system: string; installments: number;
    status: string; critical: boolean; principal_pago: number; saldo_devedor: number; parcelas_restantes: number; proximo_vencimento: string | null; em_atraso: number; total_a_pagar: number }[];
  renegociadas: { saldo: number; total_a_pagar: number; em_atraso: number; quantidade: number };
  fornecedores: { total: number; em_atraso: number; quantidade: number };
  evolucao: { month: string; saldo: number }[]; cronograma: { month: string; principal: number; juros: number }[]; obrigacoes: Obligation[];
}

export default async function DebtPage() {
  const s = await getSession();
  if (!can(s.permissions, "financeiro.endividamento")) return <EmptyState title="Sem acesso ao Endividamento" />;
  const supabase = await createClient();
  const today = todayISO();
  const { data, error } = await supabase.rpc("get_debt_overview", { p_org: s.org.id, p_today: today });
  if (error || !data) return <EmptyState title="Não foi possível carregar o endividamento" />;
  const o = data as Overview;
  const active = o.debts.filter((d) => d.status === "ativa");
  const byKind = (k: string[]) => active.filter((d) => k.includes(d.kind)).reduce((a, d) => a + toNumber(d.saldo_devedor), 0);
  const loans = byKind(["emprestimo", "financiamento"]), cards = byKind(["cartao"]), others = byKind(["fornecedor", "tributos", "outro"]);
  const total = loans + cards + others + toNumber(o.renegociadas.saldo);
  const interest12 = o.cronograma.reduce((a, c) => a + toNumber(c.juros), 0);
  const ranked = rankObligations(o.obrigacoes, today).slice(0, 15);
  const weightedRate = total > 0 ? active.reduce((a, d) => a + toNumber(d.saldo_devedor) * toNumber(d.monthly_rate), 0) / Math.max(loans + cards + others, 1) : 0;

  return (
    <div>
      <div className="mb-3 flex justify-end gap-2">{can(s.permissions, "financeiro.endividamento", "create") && <NewDebtButton />}</div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Kpi label="Saldo devedor total" value={formatBRL(total)} hint="principal a amortizar" />
        <Kpi label="Empréstimos e financiamentos" value={formatBRL(loans)} />
        <Kpi label="Cartões" value={formatBRL(cards)} />
        <Kpi label="Obrigações renegociadas" value={formatBRL(o.renegociadas.saldo)} hint={`${o.renegociadas.quantidade} acordo(s)`} />
        <Kpi label="Fornecedores em aberto" value={formatBRL(o.fornecedores.total)} hint={`${formatBRL(o.fornecedores.em_atraso)} vencidos`} tone={toNumber(o.fornecedores.em_atraso) > 0 ? "danger" : undefined} />
        <Kpi label="Juros a pagar (12 meses)" value={formatBRL(interest12)} hint={weightedRate > 0 ? `taxa média ${weightedRate.toFixed(2).replace(".", ",")}% a.m.` : undefined} />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card><CardHeader><div><CardTitle>Evolução do endividamento</CardTitle><CardDescription>Saldo devedor no fim de cada mês (exclui contas operacionais de fornecedores)</CardDescription></div></CardHeader>
          <CardContent><DebtEvolutionChart data={o.evolucao} /></CardContent></Card>
        <Card><CardHeader><div><CardTitle>Cronograma de amortização</CardTitle><CardDescription>Próximos 12 meses: principal e juros em aberto</CardDescription></div></CardHeader>
          <CardContent><TwoSeriesBars data={o.cronograma} a={{ key: "principal", label: "Principal", color: "var(--chart-4)" }} b={{ key: "juros", label: "Juros", color: "var(--chart-5)" }} /></CardContent></Card>
      </div>

      <SectionTitle aside={<span className="text-[12px] text-subtle">Risco operacional (até 40) + vencimento (até 30) + custo financeiro (até 30)</span>}>Prioridades de pagamento</SectionTitle>
      {ranked.length === 0 ? <EmptyState compact title="Nenhuma obrigação vencida ou nos próximos 45 dias" /> : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-surface-2/60 text-left text-[12px] text-muted"><tr><th className="px-3 py-2.5 font-medium">#</th><th className="px-3 py-2.5 font-medium">Obrigação</th><th className="px-3 py-2.5 font-medium">Vencimento</th><th className="px-3 py-2.5 text-right font-medium">Em aberto</th><th className="px-3 py-2.5 font-medium">Por quê</th><th className="px-3 py-2.5 text-right font-medium">Pontos</th></tr></thead>
            <tbody className="divide-y divide-border bg-surface">
              {ranked.map((r, i) => (
                <tr key={r.id}>
                  <td className="px-3 py-2.5 tabular text-muted">{i + 1}</td>
                  <td className="max-w-72 px-3 py-2.5"><p className="truncate font-medium">{r.description}</p><p className="truncate text-[11px] text-subtle">{r.creditor ?? "—"}{r.category ? ` · ${r.category}` : ""}</p></td>
                  <td className={cn("px-3 py-2.5 tabular", r.days_late > 0 && "text-danger")}>{formatDate(r.due_date)}</td>
                  <td className="px-3 py-2.5 text-right tabular">{formatBRL(r.open_amount)}</td>
                  <td className="px-3 py-2.5 text-[12px] text-muted">{r.reasons.join(" · ")}</td>
                  <td className="px-3 py-2.5 text-right"><Badge variant={r.score >= 70 ? "danger" : r.score >= 50 ? "warning" : "default"}>{r.score}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-[12px] text-subtle">Critérios: obrigações críticas, folha, aluguel, tributos e energia pesam mais (risco de parar a operação); depois atraso e proximidade do vencimento; depois juros e multa. É um apoio à decisão, não uma regra.</p>

      <SectionTitle>Dívidas cadastradas</SectionTitle>
      {o.debts.length === 0 ? <EmptyState compact title="Nenhuma dívida cadastrada" description="Cadastre empréstimos, financiamentos, cartões e parcelamentos para acompanhar saldo devedor e juros." /> : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-surface-2/60 text-left text-[12px] text-muted"><tr><th className="px-3 py-2.5 font-medium">Credor</th><th className="px-3 py-2.5 font-medium">Tipo</th><th className="px-3 py-2.5 text-right font-medium">Contratado</th><th className="px-3 py-2.5 text-right font-medium">Juros a.m.</th><th className="px-3 py-2.5 text-right font-medium">Saldo devedor</th><th className="px-3 py-2.5 text-right font-medium">Parcelas restantes</th><th className="px-3 py-2.5 font-medium">Próximo vencimento</th><th className="px-3 py-2.5 text-right font-medium">Em atraso</th><th className="px-3 py-2.5 font-medium">Status</th></tr></thead>
            <tbody className="divide-y divide-border bg-surface">
              {o.debts.map((d) => (
                <tr key={d.id}>
                  <td className="px-3 py-2.5"><p className="font-medium">{d.creditor}{d.critical && <Badge variant="danger" className="ml-2">Crítica</Badge>}</p><p className="text-[11px] text-subtle">{d.description ?? ""}</p></td>
                  <td className="px-3 py-2.5 text-muted">{KIND[d.kind]} · {d.system === "price" ? "Price" : d.system === "sac" ? "SAC" : "sem juros"}</td>
                  <td className="px-3 py-2.5 text-right tabular">{formatBRL(d.principal)}</td>
                  <td className="px-3 py-2.5 text-right tabular">{String(d.monthly_rate).replace(".", ",")}%</td>
                  <td className="px-3 py-2.5 text-right font-medium tabular">{formatBRL(d.saldo_devedor)}</td>
                  <td className="px-3 py-2.5 text-right tabular">{d.parcelas_restantes} de {d.installments}</td>
                  <td className="px-3 py-2.5">{formatDate(d.proximo_vencimento)}</td>
                  <td className={cn("px-3 py-2.5 text-right tabular", toNumber(d.em_atraso) > 0 && "text-danger")}>{formatBRL(d.em_atraso)}</td>
                  <td className="px-3 py-2.5"><Badge variant={d.status === "quitada" ? "success" : "default"}>{d.status === "ativa" ? "Ativa" : d.status === "quitada" ? "Quitada" : d.status}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-[12px] text-subtle">As parcelas ficam em <Link href="/financeiro/contas-a-pagar" className="underline">Contas a pagar</Link>. No DRE, só os juros entram como despesa financeira; o principal é amortização.</p>
    </div>
  );
}
