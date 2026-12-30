import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatMonthLabel, formatNumber, formatPercent, todayISO } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";
import { buildBalance, yearParam, type BalanceMonth } from "@/lib/finance/store";
import { storeBalance } from "@/modules/loja/queries";
import { PageHeader, YearNav } from "@/modules/loja/ui/bits";
import { ScrollNow } from "@/modules/loja/ui/scroll-now";
import { cn } from "@/lib/utils";
import { ResultTabs } from "@/modules/loja/ui/result-tabs";

export const metadata: Metadata = { title: "Balanço" };
const two = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const short = (m: string) => formatMonthLabel(`${m}-01`).slice(0, 3);

type Row = { label: string; get: (m: BalanceMonth) => number | null; kind?: "int" | "pct" | "result"; cls?: string };
const sales = (k: "gross" | "net") => (m: BalanceMonth) => (m.hasSales ? m[k] : null);
/** Detalhe que só existe quando as vendas foram lançadas dia a dia. */
const daily = (k: "card_gross" | "card_net" | "cash" | "days_worked") => (m: BalanceMonth) => (m.hasSales && !m.consolidated ? m[k] : null);
const TOP: Row[] = [
  { label: "Vendas brutas maquininhas", get: daily("card_gross") }, { label: "Vendas líquidas maquininhas", get: daily("card_net") }, { label: "Dinheiro", get: daily("cash") },
  { label: "Total bruto", get: sales("gross"), cls: "font-semibold" }, { label: "Total líquido", get: sales("net"), cls: "font-semibold" },
  { label: "Dias trabalhados", get: (m) => (m.singleDay ? null : daily("days_worked")(m)), kind: "int" }, { label: "Média por dia, bruto", get: (m) => m.avgGross }, { label: "Média por dia, líquida", get: (m) => m.avgNet },
  { label: "Evolução sobre o mês anterior", get: (m) => m.growth, kind: "pct" },
];
const BOTTOM: Row[] = [
  { label: "Total de entradas (líquido)", get: (m) => (m.hasSales || m.other_in ? m.net + m.other_in : null), cls: "font-medium" }, { label: "Total de saídas (pago)", get: (m) => m.paid || null, cls: "font-medium" },
  { label: "Lucro / prejuízo", get: (m) => m.result, kind: "result", cls: "text-[15px] font-semibold" },
];

export default async function BalancePage({ searchParams }: { searchParams: Promise<{ ano?: string }> }) {
  const s = await getSession();
  if (!can(s.permissions, "financeiro")) return <EmptyState title="Sem acesso ao financeiro" />;
  const today = todayISO(), year = yearParam((await searchParams).ano, today);
  const b = buildBalance(await storeBalance(s.org.id, s.unitId, year));
  const cols = [...b.months, b.total], current = today.slice(0, 7);
  const cell = (r: Row, m: BalanceMonth) => {
    const v = r.get(m);
    if (v === null) return <span className="text-subtle">—</span>;
    if (r.kind === "int") return formatNumber(v);
    if (r.kind === "pct") return <span className={v < 0 ? "text-danger" : "text-success"}>{v > 0 ? "+" : ""}{formatPercent(v)}</span>;
    return <span className={r.kind === "result" ? (v < 0 ? "text-danger" : "text-success") : ""}>{two.format(v)}</span>;
  };
  const first = "sticky left-0 z-10 w-44 min-w-36 px-3 py-2 text-left sm:min-w-60";
  const body = (rows: Row[]) => rows.map((r) => (
    <tr key={r.label} className={r.cls}><th className={cn(first, "bg-surface", !r.cls && "font-normal")}>{r.label}</th>
      {cols.map((m) => <td key={m.month} className={cn("whitespace-nowrap px-3 py-2 text-right tabular", m.month === current && "bg-accent/25", m.month === "total" && "bg-surface-2/60 font-semibold")}>{cell(r, m)}</td>)}</tr>));
  const names = (l: string[]) => l.map(short).join(", ");
  return (
    <div>
      <PageHeader title="Balanço da loja" description="Calculado com as vendas do dia e as contas pagas. Valores em R$." aside={<YearNav path="/balanco" year={year} />} />
      <ResultTabs />
      {(b.missingSales.length > 0 || b.missingCosts.length > 0) && (
        <p className="mb-4 rounded-lg border border-warning/30 bg-warning/6 px-4 py-2.5 text-[13px]"><b>O resultado do ano está incompleto.</b>{" "}
          {b.missingSales.length > 0 && <>Sem vendas lançadas: {names(b.missingSales)}. </>}{b.missingCosts.length > 0 && <>Sem contas pagas: {names(b.missingCosts)}.</>}</p>
      )}
      <ScrollNow>
        <table className="w-full text-[13px]">
          <thead className="text-[12px] text-muted"><tr className="bg-surface-2"><th className={cn(first, "bg-surface-2 font-medium")}>{year}</th>
            {cols.map((m) => <th key={m.month} data-now={m.month === current || undefined} className="px-3 py-2 text-right font-medium">{m.month === "total" ? "Ano" : m.month === current ? `${short(m.month)}*` : short(m.month)}</th>)}</tr></thead>
          <tbody className="divide-y divide-border bg-surface">{body(TOP)}</tbody>
          <tbody className="divide-y divide-border border-t-4 border-surface-2 bg-surface">{body(BOTTOM)}</tbody>
        </table>
      </ScrollNow>
      <p className="mt-3 text-[12px] text-subtle">{String(year) === current.slice(0, 4) && "* Mês em andamento. "}Maquininhas somam crédito, débito e Pix. {b.total.consolidated && "Nos meses lançados pelo total, só existe o valor líquido; bruto, dinheiro e dias aparecem quando as vendas entram dia a dia. "}{b.total.singleDay && "Meses lançados num único dia, com o total do mês, não têm dias trabalhados nem média por dia. "}Saídas contam no mês em que foram pagas; veja o que falta pagar em <Link href="/contas" className="underline">Contas da loja</Link>.</p>
    </div>
  );
}
