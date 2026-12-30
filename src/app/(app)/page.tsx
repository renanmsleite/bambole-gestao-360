import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatBRL, formatDate, formatMonthLabel, todayISO } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel, Stat } from "@/modules/cockpit/blocks";
import { parseEntryFilters, queryEntries } from "@/modules/financeiro/queries";
import { salesOfMonth, storeBalance } from "@/modules/loja/queries";
import { addDays, buildBalance, monthDays } from "@/lib/finance/store";
import { PageHeader } from "@/modules/loja/ui/bits";
import { DayButton } from "@/modules/loja/ui/day-form";
import { NewBillButton, PayList } from "@/modules/loja/ui/controls";

export const metadata: Metadata = { title: "Início" };

export default async function HomePage() {
  const s = await getSession();
  const P = s.permissions;
  if (!can(P, "financeiro")) return <EmptyState title="Sem acesso ao financeiro" description="Peça a um proprietário para liberar o acesso em Configurações › Permissões." />;
  const today = todayISO(), ym = today.slice(0, 7);
  const f = parseEntryFilters("pagar", {});
  const [rows, sales, next7, later] = await Promise.all([
    storeBalance(s.org.id, s.unitId, Number(ym.slice(0, 4))), salesOfMonth(s.org.id, s.unitId, ym),
    queryEntries(s.org.id, s.unitId, { ...f, ate: addDays(today, 7) }), queryEntries(s.org.id, s.unitId, { ...f, de: addDays(today, 8), ate: addDays(today, 30) }),
  ]);
  const m = buildBalance(rows).months.find((x) => x.month === ym)!;
  const filled = new Set(sales.map((x) => x.day));
  const day = sales.find((x) => x.day === today);
  // Só cobra dias esquecidos a partir do primeiro lançamento do mês
  const first = sales[0]?.day;
  const missing = first ? monthDays(ym).filter((d) => d > first && d < today && !filled.has(d)) : [];
  const create = can(P, "financeiro", "create");
  return (
    <div>
      <PageHeader title={formatMonthLabel(`${ym}-01`, "long")} description="Como está o caixa da loja e o que precisa ser pago."
        aside={create && <><DayButton label={day ? "Corrigir vendas de hoje" : "Lançar vendas de hoje"} variant="outline" sale={day} day={today} canDelete={can(P, "financeiro", "delete")} /><NewBillButton label="Nova conta ou boleto" /></>} />
      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <Stat label="Entradas líquidas do mês" value={formatBRL(m.net)} empty={m.hasSales ? null : "Sem vendas lançadas"} hint={`Bruto ${formatBRL(m.gross)}`} href="/vendas" />
        <Stat label="Saídas pagas no mês" value={formatBRL(m.paid)} empty={m.paid ? null : "Nada pago ainda"} hint={m.open ? `Falta pagar ${formatBRL(m.open)}` : undefined} href="/contas" />
        <Stat label={m.result !== null && m.result < 0 ? "Prejuízo até agora" : "Lucro até agora"} value={formatBRL(m.result)} empty={m.result === null ? "Depende das vendas" : null}
          tone={m.result === null ? undefined : m.result < 0 ? "danger" : "success"} hint="Entradas líquidas − saídas pagas" href="/balanco" />
        <Stat label="Contas vencidas" value={formatBRL(next7.totals.overdue)} empty={next7.totals.overdue ? null : "Nenhuma"} tone="danger" href="/contas/lancamentos?status=vencida" />
      </div>
      {missing.length > 0 && (
        <p className="mt-3 rounded-lg border border-warning/30 bg-warning/6 px-4 py-2.5 text-[13px]">
          {missing.length === 1 ? "Falta lançar as vendas de " : `Faltam as vendas de ${missing.length} dias: `}{missing.slice(0, 6).map((d) => formatDate(d).slice(0, 5)).join(", ")}{missing.length > 6 ? "…" : ""}. <Link href="/vendas" className="font-medium underline">Lançar</Link> ou marcar que a loja não abriu.
        </p>
      )}
      <div className="mt-3 grid items-start gap-3 sm:mt-4 sm:gap-4 lg:grid-cols-2">
        <Panel title="Vencidas e próximos 7 dias" aside={<b className="text-sm tabular">{formatBRL(next7.totals.open)}</b>}>
          {next7.rows.length ? <PayList rows={next7.rows} orgId={s.org.id} canPay={create} canEdit={can(P, "financeiro", "edit")} canReverse={can(P, "financeiro", "delete")} />
            : <p className="py-2 text-[13px] text-muted">Nenhuma conta para pagar nos próximos 7 dias.</p>}
        </Panel>
        <Panel title="De 8 a 30 dias" aside={<b className="text-sm tabular">{formatBRL(later.totals.open)}</b>}>
          {later.rows.length ? <PayList rows={later.rows} orgId={s.org.id} canPay={create} canEdit={can(P, "financeiro", "edit")} canReverse={can(P, "financeiro", "delete")} />
            : <p className="py-2 text-[13px] text-muted">Nada lançado para esse período.</p>}
        </Panel>
      </div>
      {next7.count > next7.rows.length && <p className="mt-3 text-[13px] text-muted">Mostrando {next7.rows.length} de {next7.count} contas. <Link href="/contas/lancamentos" className="underline">Ver todas</Link></p>}
    </div>
  );
}
