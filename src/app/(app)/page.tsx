import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, CalendarClock, ChartColumn, ChevronRight, CircleAlert, ListChecks, ShoppingBag, type LucideIcon } from "lucide-react";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate, formatMonthLabel, formatPercent, todayISO, toNumber } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { parseEntryFilters, queryEntries } from "@/modules/financeiro/queries";
import { balanceMonths, financeChecks, salesOfMonth } from "@/modules/loja/queries";
import { addDays, monthDays, monthParam, shiftMonth } from "@/lib/finance/store";
import { SalesEvolutionChart } from "@/modules/financeiro/ui/charts";
import { MonthNav } from "@/modules/loja/ui/bits";
import { BillAlerts } from "@/modules/loja/ui/alerts";
import { PayList } from "@/modules/loja/ui/controls";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Visão geral" };
const SHOWN = 6;
const lower = (ym: string) => formatMonthLabel(`${ym}-01`, "long").toLowerCase();
const card = "min-w-0 rounded-lg border border-border bg-surface shadow-card";
const TONE = { butter: "bg-accent text-accent-foreground", aqua: "bg-aqua/30 text-info", rose: "bg-rose/25 text-danger", mustard: "bg-mustard/30 text-warning" };

function Kpi({ icon: Icon, tone, label, value, hint, delta, better = "up", valueClass, href }: {
  icon: LucideIcon; tone: keyof typeof TONE; label: string; value: string | null; hint: string; delta?: number | null; better?: "up" | "down"; valueClass?: string; href: string;
}) {
  const good = delta != null && (better === "up" ? delta >= 0 : delta <= 0);
  return (
    <Link href={href} className={cn(card, "block p-3 transition-colors hover:border-border-strong sm:p-4")}>
      <p className="flex items-center gap-2 text-[12px] text-muted sm:text-[13px]"><span className={cn("grid size-8 shrink-0 place-items-center rounded-[9px]", TONE[tone])}><Icon className="size-4" strokeWidth={1.75} aria-hidden /></span>{label}</p>
      <p className={cn("mt-3 truncate text-[17px] font-bold tracking-tight tabular sm:text-[22px] xl:text-2xl", value === null ? "text-subtle" : valueClass)}>{value ?? "—"}</p>
      <p className="mt-1.5 text-[12px] text-muted">{delta != null && <b className={good ? "text-success" : "text-danger"}>{delta > 0 ? "↑" : "↓"} {formatPercent(Math.abs(delta))} </b>}{hint}</p>
    </Link>
  );
}
function Attention({ icon: Icon, tone, title, detail, href }: { icon: LucideIcon; tone: keyof typeof TONE; title: string; detail: string; href: string }) {
  return (
    <li><Link href={href} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2/60">
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-[9px]", TONE[tone])}><Icon className="size-[18px]" strokeWidth={1.75} aria-hidden /></span>
      <span className="min-w-0 flex-1"><b className="block text-[13px]">{title}</b><span className="block text-[12px] text-muted">{detail}</span></span>
      <ChevronRight className="size-4 shrink-0 text-subtle" aria-hidden />
    </Link></li>
  );
}
const n = (x: number, one: string, many: string) => (x === 1 ? `1 ${one}` : `${x} ${many}`);

/** O que eu tenho que pagar? A loja está dando lucro? */
export default async function HomePage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const s = await getSession(), P = s.permissions;
  if (!can(P, "financeiro")) return <EmptyState title="Sem acesso ao financeiro" description="Peça a um proprietário para liberar o acesso em Configurações › Permissões." />;
  const { mes } = await searchParams, today = todayISO(), current = today.slice(0, 7), asked = mes ? monthParam(mes, today) : null, base = Number((asked ?? current).slice(0, 4));
  const f = parseEntryFilters("pagar", {}), q = (de: string | null, ate: string) => queryEntries(s.org.id, s.unitId, { ...f, ...(de ? { de } : {}), ate });
  // Contas do mês escolhido (sem escolher, o mês atual): do atual, só de hoje em diante; as vencidas aparecem à parte
  const billYm = asked ?? current, billFrom = billYm === current ? today : `${billYm}-01`, billTo = monthDays(billYm).at(-1)!, after = shiftMonth(billYm, 1);
  const db = await createClient();
  const [months, sales, late, now, week, checks, goals, bills, next] = await Promise.all([
    balanceMonths(s.org.id, s.unitId, [base - 2, base - 1, base]), salesOfMonth(s.org.id, s.unitId, current),
    q(null, addDays(today, -1)), q(today, today), q(addDays(today, 1), addDays(today, 7)), financeChecks(s.org.id),
    db.from("sales_goals").select("month, amount, unit_id").eq("org_id", s.org.id), q(billFrom, billTo), q(`${after}-01`, monthDays(after).at(-1)!),
  ]);
  // Sem pedir um mês, mostra o mais recente que já tem vendas
  const ym = asked ?? months.filter((x) => x.month <= current && x.hasSales).at(-1)?.month ?? current;
  const at = months.findIndex((x) => x.month === ym), m = months[at]!, prev = months[at - 1], closed = ym < current;
  // Mês em andamento não é comparado com um mês inteiro
  const vs = (now: number, before: number | undefined) => (closed && before ? now / before - 1 : null);
  const versus = prev && `sobre ${lower(prev.month).split(" ")[0]}`;
  const chart = months.slice(Math.max(12, at - 11), at + 1).map((x) => { const old = months.find((y) => y.month === `${Number(x.month.slice(0, 4)) - 1}${x.month.slice(4)}`); return { month: `${x.month}-01`, atual: x.hasSales ? x.net : null, anterior: old?.hasSales ? old.net : null }; }).filter((x) => x.atual !== null || x.anterior !== null);
  const goalOf = (month: string) => { const g = (goals.data ?? []).filter((x) => String(x.month).startsWith(month)); return toNumber((g.find((x) => x.unit_id === s.unitId) ?? g.find((x) => !x.unit_id))?.amount ?? 0); };
  const goalYm = goalOf(ym) || asked ? ym : current, goal = goalOf(goalYm), goalMonth = months.find((x) => x.month === goalYm)!, reached = goal && goalMonth.hasSales ? goalMonth.net / goal : null;
  const year = months.filter((x) => x.month.startsWith(ym.slice(0, 4)) && x.month <= ym && x.hasSales), yearResult = year.reduce((a, x) => a + x.result!, 0);
  const rows = [...late.rows, ...now.rows, ...week.rows], total = late.count + now.count + week.count, dueSum = now.totals.open + week.totals.open;
  const filled = new Set(sales.map((x) => x.day)), first = sales[0]?.day, missing = first ? monthDays(current).filter((d) => d > first && d < today && !filled.has(d)) : [];
  const attention = [
    late.count > 0 && <Attention key="v" icon={CircleAlert} tone="rose" title={n(late.count, "conta vencida", "contas vencidas")} detail={formatBRL(late.totals.open)} href="/contas/lancamentos?status=vencida" />,
    now.count > 0 && <Attention key="h" icon={CalendarClock} tone="butter" title={n(now.count, "conta vence hoje", "contas vencem hoje")} detail={formatBRL(now.totals.open)} href={`/contas/lancamentos?de=${today}&ate=${today}`} />,
    checks.length > 0 && <Attention key="c" icon={ListChecks} tone="mustard" title={n(checks.length, "lançamento para conferir", "lançamentos para conferir")} detail={`Podem estar errados: ${formatBRL(checks.reduce((a, c) => a + c.amount, 0))}`} href="/conferencia" />,
    missing.length > 0 && <Attention key="d" icon={ShoppingBag} tone="aqua" title={n(missing.length, "dia sem vendas lançadas", "dias sem vendas lançadas")} detail={missing.slice(0, 4).map((d) => formatDate(d).slice(0, 5)).join(", ") + (missing.length > 4 ? "…" : "")} href="/vendas" />,
    !months.find((x) => x.month === current)!.hasSales && <Attention key="s" icon={ShoppingBag} tone="aqua" title={`Vendas de ${lower(current).split(" ")[0]} não lançadas`} detail="O resultado do mês depende delas" href="/vendas" />,
  ].filter(Boolean);
  const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${today}T12:00:00Z`));
  const res = m.result, hour = Number(new Intl.DateTimeFormat("pt-BR", { hour: "numeric", hourCycle: "h23", timeZone: "America/Sao_Paulo" }).format(new Date()));
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">Visão geral</h1><p className="mt-1 text-[13px] text-muted first-letter:uppercase">{weekday}</p></div>
        <MonthNav path="/" ym={ym} />
      </div>
      <section className="relative overflow-hidden rounded-lg border border-border bg-cream px-5 py-5 sm:pr-72">
        <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 hidden w-72 sm:block">
          <span className="absolute -top-20 right-2 size-56 rounded-full border-2 border-mustard/60" /><span className="absolute -bottom-32 right-32 size-44 rounded-full bg-mustard/45" />
          <span className="absolute -top-2 right-24 size-24 rounded-full bg-rose/40" /><span className="absolute -bottom-16 -right-9 size-40 rounded-full bg-aqua/60" />
        </div>
        <h2 className="text-[17px] font-bold tracking-tight">{hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite"}, {s.user.name.split(" ")[0]}!</h2>
        <p className="mt-1 max-w-2xl text-[13px] text-accent-foreground sm:text-sm">
          {res === null ? `Ainda não há vendas lançadas em ${lower(ym)}. ` : <>Em {lower(ym)}{closed ? "" : ", até agora,"} {res < 0 ? "faltaram" : "sobraram"} <b>{formatBRL(Math.abs(res))}</b>. </>}
          {total ? <>Você tem <b>{formatBRL(late.totals.open + dueSum)}</b> para pagar até {formatDate(addDays(today, 7)).slice(0, 5)}.</> : "Nada para pagar nos próximos 7 dias."}
        </p>
      </section>
      <BillAlerts />
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">
        <Kpi icon={ArrowDownLeft} tone="aqua" label="Entrou" value={m.hasSales ? formatBRL(m.net + m.other_in) : null} delta={vs(m.net + m.other_in, prev && prev.net + prev.other_in)} hint={!m.hasSales ? "Sem vendas lançadas" : closed && prev?.hasSales ? versus! : "Vendas, já sem as taxas"} href={`/vendas?mes=${ym}`} />
        <Kpi icon={ArrowUpRight} tone="rose" label="Saiu" value={m.paid ? formatBRL(m.paid) : null} better="down" delta={m.paid ? vs(m.paid, prev?.paid) : null} hint={m.open ? `Falta pagar ${formatBRL(m.open)}` : closed && prev?.paid ? versus! : "Contas pagas"} href={`/contas?mes=${ym}`} />
        <Kpi icon={ChartColumn} tone="mustard" label={res !== null && res < 0 ? "Prejuízo" : "Lucro"} value={res === null ? null : formatBRL(Math.abs(res))} valueClass={res !== null && res < 0 ? "text-danger" : "text-success"}
          hint={res === null ? "Depende das vendas" : m.net + m.other_in ? `${formatPercent(res / (m.net + m.other_in))} do que entrou` : ""} href="/resultado" />
        <Kpi icon={CalendarClock} tone="butter" label={`${billYm < current ? "Em aberto de" : "A vencer em"} ${lower(billYm).split(" ")[0]}`} value={bills.count ? formatBRL(bills.totals.open) : "Nada"}
          hint={billYm === current && late.count ? `Mais ${formatBRL(late.totals.open)} já vencidos` : bills.count ? n(bills.count, "conta", "contas") : billYm >= current && next.count ? `Em ${lower(after).split(" ")[0]}: ${formatBRL(next.totals.open)}` : "Nenhuma conta"} href={`/contas/lancamentos?de=${billFrom}&ate=${billTo}`} />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <section className={card} aria-labelledby="pagar">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-2 pt-4"><div><h2 id="pagar" className="text-[15px] font-bold tracking-tight">O que pagar</h2><p className="mt-0.5 text-[12px] text-muted">Vencidas e próximos 7 dias</p></div>
            {total > 0 && <Link href={`/contas/lancamentos?ate=${addDays(today, 7)}`} className="text-[12px] font-bold text-primary hover:underline">{total > SHOWN ? `Ver as ${total}` : "Ver contas"}</Link>}</div>
          <div className="px-4 pb-2">{rows.length ? <PayList rows={rows.slice(0, SHOWN)} orgId={s.org.id} canPay={can(P, "financeiro", "create")} canEdit={can(P, "financeiro", "edit")} canReverse={can(P, "financeiro", "delete")} />
            : <p className="pb-3 text-[13px] text-muted">Nenhuma conta vencida nem para os próximos 7 dias.</p>}</div>
        </section>
        <section className={cn(card, "overflow-hidden")} aria-labelledby="atencao">
          <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-4"><h2 id="atencao" className="text-[15px] font-bold tracking-tight">Precisa de atenção</h2>{attention.length > 0 && <span className="rounded-[5px] bg-surface-2 px-2 py-1 text-[11px] font-semibold text-muted">{n(attention.length, "aviso", "avisos")}</span>}</div>
          {attention.length ? <ul className="divide-y divide-border pb-1">{attention}</ul> : <p className="px-4 pb-4 text-[13px] text-muted">Tudo em dia.</p>}
        </section>
        <section className={cn(card, "p-4")} aria-labelledby="evolucao">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><div><h2 id="evolucao" className="text-[15px] font-bold tracking-tight">Evolução das vendas</h2><p className="mt-0.5 text-[12px] text-muted">Valor líquido por mês, até {lower(ym)}</p></div>
            <p className="flex gap-3 text-[12px] text-muted"><span className="flex items-center gap-1.5"><i className="size-2 rounded-full bg-[var(--chart-1)]" />Vendas</span><span className="flex items-center gap-1.5"><i className="size-2 rounded-full bg-[var(--chart-2)]" />Um ano antes</span></p></div>
          {chart.length > 1 ? <SalesEvolutionChart data={chart} /> : <p className="py-6 text-[13px] text-muted">O gráfico aparece com pelo menos dois meses de vendas.</p>}
        </section>
        <section className={cn(card, "p-4")} aria-labelledby="meta">
          <div className="flex items-start justify-between gap-2"><div><h2 id="meta" className="text-[15px] font-bold tracking-tight">Meta do mês</h2><p className="mt-0.5 text-[12px] text-muted">{formatMonthLabel(`${goalYm}-01`, "long")}</p></div>{can(P, "configuracoes.metas") && <Link href="/configuracoes/metas" className="text-[12px] font-bold text-primary hover:underline">Ver metas</Link>}</div>
          {!goal ? <p className="mt-4 text-[13px] text-muted">Nenhuma meta definida para este mês.</p> : (
            <div className="mt-4 flex items-center gap-4">
              <div className="grid size-28 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(var(--mustard) ${Math.min(1, reached ?? 0) * 100}%, var(--surface-2) 0)` }}>
                <div className="grid size-[88px] place-content-center rounded-full bg-surface text-center"><b className="text-xl tracking-tight tabular">{reached === null ? "—" : formatPercent(reached)}</b><span className="text-[11px] text-muted">atingido</span></div></div>
              <dl className="min-w-0 text-[13px]"><dt className="text-muted">Vendido</dt><dd className="text-[17px] font-bold tabular">{goalMonth.hasSales ? formatBRL(goalMonth.net) : "Sem vendas lançadas"}</dd><dt className="mt-2 text-muted">Meta</dt><dd className="font-bold tabular">{formatBRL(goal)}</dd></dl>
            </div>)}
          <dl className="mt-4 grid gap-1.5 border-t border-border pt-3 text-[13px]">
            {goal > 0 && goalMonth.hasSales && <div className="flex justify-between gap-2"><dt className="text-muted">{goalMonth.net >= goal ? "Passou da meta em" : "Falta para a meta"}</dt><dd className="font-bold tabular">{formatBRL(Math.abs(goal - goalMonth.net))}</dd></div>}
            {year.length > 1 && <div className="flex justify-between gap-2"><dt className="text-muted">{yearResult < 0 ? "Prejuízo" : "Lucro"} em {ym.slice(0, 4)}, até {lower(ym).split(" ")[0]}</dt><dd className={cn("font-bold tabular", yearResult < 0 ? "text-danger" : "text-success")}>{formatBRL(Math.abs(yearResult))}</dd></div>}
          </dl>
          <Button asChild variant="outline" size="sm" className="mt-4 w-full"><Link href={`/resultado?ano=${ym.slice(0, 4)}`}>Ver o resultado completo</Link></Button>
        </section>
      </div>
    </div>
  );
}
