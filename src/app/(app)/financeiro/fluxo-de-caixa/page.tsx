import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/period";
import { formatBRL, formatDate, todayISO, toNumber } from "@/lib/format";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Kpi, SectionTitle } from "@/modules/central/kpi";
import { BalanceChart } from "@/modules/financeiro/ui/charts";
import { FinanceCalendar, type CalendarItem } from "@/modules/financeiro/ui/calendar";
import { NewMovementButtons } from "@/modules/financeiro/ui/new-movement";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Fluxo de caixa" };

interface CashFlow {
  saldo_inicial: number; entradas: number; saidas: number; saldo_final: number; saldo_disponivel: number; saldo_comprometido: number;
  saldo_projetado: number; receber_30: number; receber_incertos: number;
  projecoes: { days: number; date: string; saldo: number; receber: number; pagar: number }[];
  diario: { date: string; saldo: number }[]; futuro: { date: string; saldo: number }[];
  categorias: { category: string; kind: "pagar" | "receber"; total: number }[];
}

export default async function CashFlowPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await getSession();
  const sp = await searchParams;
  const today = todayISO();
  const period = resolvePeriod(sp, today);
  const month = /^\d{4}-\d{2}$/.test(sp.mes ?? "") ? sp.mes! : today.slice(0, 7);
  const [yy, mm] = month.split("-").map(Number);
  const shift = (n: number) => { const d = new Date(Date.UTC(yy!, mm! - 1 + n, 1)); return d.toISOString().slice(0, 7); };
  const href = (mes: string) => { const p = new URLSearchParams(sp as Record<string, string>); p.set("mes", mes); return `?${p.toString()}`; };
  const supabase = await createClient();
  const monthEnd = new Date(Date.UTC(yy!, mm!, 0)).toISOString().slice(0, 10);

  const [{ data, error }, cal] = await Promise.all([
    supabase.rpc("get_cash_flow", { p_org: s.org.id, p_unit: s.unitId, p_from: period.from, p_to: period.to, p_today: today }),
    supabase.from("v_financial_entries").select("id, kind, description, due_date, open_amount, amount, display_status")
      .eq("org_id", s.org.id).gte("due_date", `${month}-01`).lte("due_date", monthEnd).neq("status", "cancelado").neq("status", "renegociado").limit(2000),
  ]);
  if (error || !data) return <EmptyState title="Não foi possível carregar o fluxo de caixa" />;
  const c = data as CashFlow;
  const inCats = c.categorias.filter((x) => x.kind === "receber");
  const outCats = c.categorias.filter((x) => x.kind === "pagar");

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">Período: {formatDate(period.from)} a {formatDate(period.to)} <span className="text-subtle">(altere no seletor do topo)</span></p>
        {can(s.permissions, "financeiro", "create") && <div className="flex gap-2"><NewMovementButtons /></div>}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Saldo inicial" value={formatBRL(c.saldo_inicial)} hint={`em ${formatDate(period.from)}`} />
        <Kpi label="Entradas" value={formatBRL(c.entradas)} tone="success" />
        <Kpi label="Saídas" value={formatBRL(c.saidas)} />
        <Kpi label="Saldo final" value={formatBRL(c.saldo_final)} tone={toNumber(c.saldo_final) < 0 ? "danger" : undefined} hint={`em ${formatDate(period.to)}`} />
        <Kpi label="Saldo disponível (hoje)" value={formatBRL(c.saldo_disponivel)} tone={toNumber(c.saldo_disponivel) < 0 ? "danger" : undefined} />
        <Kpi label="Saldo comprometido" value={formatBRL(c.saldo_comprometido)} hint="a pagar vencido + próximos 30 dias" />
        <Kpi label="A receber (30 dias)" value={formatBRL(c.receber_30)} hint="inclui vencidos há até 30 dias" />
        <Kpi label="Saldo projetado (30 dias)" value={formatBRL(c.saldo_projetado)} tone={toNumber(c.saldo_projetado) < 0 ? "danger" : undefined} />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><div><CardTitle>Evolução do saldo</CardTitle><CardDescription>Realizado no período e projeção de 90 dias</CardDescription></div></CardHeader>
          <CardContent><BalanceChart realized={c.diario} projected={c.futuro} /></CardContent>
        </Card>
        <Card>
          <CardHeader><div><CardTitle>Projeções</CardTitle><CardDescription>A partir de hoje</CardDescription></div></CardHeader>
          <CardContent className="overflow-x-auto pt-2">
            <table className="w-full text-[13px]">
              <thead className="text-left text-[11px] text-muted"><tr><th className="py-1.5 font-medium">Prazo</th><th className="py-1.5 text-right font-medium">Receber</th><th className="py-1.5 text-right font-medium">Pagar</th><th className="py-1.5 text-right font-medium">Saldo</th></tr></thead>
              <tbody className="divide-y divide-border">
                {c.projecoes.map((p) => (
                  <tr key={p.days}><td className="py-2">{p.days}d</td><td className="py-2 text-right tabular text-success">{formatBRL(p.receber)}</td>
                    <td className="py-2 text-right tabular">{formatBRL(p.pagar)}</td>
                    <td className={cn("py-2 text-right font-medium tabular", toNumber(p.saldo) < 0 && "text-danger")}>{formatBRL(p.saldo)}</td></tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-[11px] text-subtle">Saldo projetado = disponível + a receber até a data (excluindo vencidos há mais de 30 dias) − a pagar até a data (incluindo vencidos).</p>
          </CardContent>
        </Card>
      </div>

      <SectionTitle>Calendário financeiro</SectionTitle>
      <Card><CardContent className="pt-5">
        <FinanceCalendar month={month} today={today} items={(cal.data ?? []).map((x) => ({ ...x, open_amount: Number(x.open_amount), amount: Number(x.amount) })) as CalendarItem[]}
          prevHref={href(shift(-1))} nextHref={href(shift(1))} />
      </CardContent></Card>

      <SectionTitle>Movimentação por categoria no período</SectionTitle>
      <div className="grid gap-3 lg:grid-cols-2">
        {[{ t: "Entradas", list: inCats }, { t: "Saídas", list: outCats }].map(({ t, list }) => (
          <Card key={t}>
            <CardHeader><CardTitle>{t}</CardTitle></CardHeader>
            <CardContent className="pt-2">
              {list.length === 0 ? <p className="text-[13px] text-muted">Sem movimentação.</p> : (
                <ul className="divide-y divide-border">{list.map((x) => <li key={x.category} className="flex justify-between py-2 text-sm"><span>{x.category}</span><span className="tabular">{formatBRL(x.total)}</span></li>)}</ul>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
