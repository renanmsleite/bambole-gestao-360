"use client";
import * as React from "react";
import * as S from "@/lib/finance/simulators";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { formatBRL, parseBRL } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface SimDefaults { cardFeePct: number; anticipationPct: number; fixedMonthly: number | null; mcPct: number | null; avgTicket: number | null; workingDays: number }

const TABS = [
  ["precificacao", "Precificação"], ["markup", "Markup"], ["margem", "Margem de contribuição"], ["promocao", "Promoções"],
  ["equilibrio", "Ponto de equilíbrio"], ["meta", "Meta de faturamento"], ["emprestimo", "Empréstimos"], ["antecipacao", "Antecipação"],
  ["giro", "Capital de giro"], ["investimento", "Investimentos"], ["contratacao", "Contratação"],
] as const;
export type Tab = (typeof TABS)[number][0];
export const SIM_TABS = TABS;

const pct = (n: number | null | undefined, d = 1) => (n === null || n === undefined || !Number.isFinite(n) ? "—" : `${n.toFixed(d).replace(".", ",")}%`);

/** Estado de formulário numérico simples: strings no padrão brasileiro. */
function useNums<T extends Record<string, string>>(initial: T) {
  const [v, setV] = React.useState(initial);
  const n = (k: keyof T) => parseBRL(v[k]) ?? 0;
  const bind = (k: keyof T) => ({ value: v[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setV((s) => ({ ...s, [k]: e.target.value })), inputMode: "decimal" as const });
  return { v, n, bind, setV };
}
const num = (x: number) => String(Math.round(x * 100) / 100).replace(".", ",");

function Result({ items, error, note }: { items: { label: string; value: string; strong?: boolean; tone?: "danger" | "success" }[]; error?: string | null; note?: React.ReactNode }) {
  if (error) return <div className="rounded-lg border border-warning/30 bg-warning/6 p-4 text-sm text-warning">{error}</div>;
  return (
    <div className="rounded-lg bg-surface-2 p-4">
      <dl className="grid gap-3 sm:grid-cols-2">
        {items.map((i) => (
          <div key={i.label}><dt className="text-[12px] text-muted">{i.label}</dt>
            <dd className={cn("tabular", i.strong ? "text-xl font-semibold" : "text-base font-medium", i.tone === "danger" && "text-danger", i.tone === "success" && "text-success")}>{i.value}</dd></div>
        ))}
      </dl>
      {note && <div className="mt-3 border-t border-border pt-3 text-[12px] text-muted">{note}</div>}
    </div>
  );
}
function attempt<T>(fn: () => T): { r: T | null; e: string | null } {
  try { return { r: fn(), e: null }; } catch (err) { return { r: null, e: err instanceof S.SimulationError ? err.message : "Verifique os valores." }; }
}

export function Simulators({ defaults, initialTab = "promocao" }: { defaults: SimDefaults; initialTab?: Tab }) {
  const [tab, setTab] = React.useState<Tab>(initialTab);
  return (
    <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
      <nav className="flex gap-1 overflow-x-auto lg:flex-col" role="tablist" aria-label="Simuladores">
        {TABS.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={cn("whitespace-nowrap rounded-md px-3 py-2 text-left text-[13px]", tab === k ? "bg-surface-2 font-medium text-foreground" : "text-muted hover:bg-surface-2/60")}>{l}</button>
        ))}
      </nav>
      <div>
        {tab === "precificacao" && <Pricing d={defaults} />}
        {tab === "markup" && <Markup />}
        {tab === "margem" && <Contribution d={defaults} />}
        {tab === "promocao" && <Promo d={defaults} />}
        {tab === "equilibrio" && <BreakEven d={defaults} />}
        {tab === "meta" && <Target d={defaults} />}
        {tab === "emprestimo" && <Loan />}
        {tab === "antecipacao" && <Anticipation d={defaults} />}
        {tab === "giro" && <WorkingCapital />}
        {tab === "investimento" && <Investment />}
        {tab === "contratacao" && <Hiring d={defaults} />}
      </div>
    </div>
  );
}

function Shell({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) {
  return <Card><CardHeader><div><CardTitle>{title}</CardTitle><CardDescription>{desc}</CardDescription></div></CardHeader><CardContent className="grid gap-5">{children}</CardContent></Card>;
}
const Grid = ({ children }: { children: React.ReactNode }) => <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{children}</div>;

function Pricing({ d }: { d: SimDefaults }) {
  const f = useNums({ cost: "45", taxes: "6", card: num(d.cardFeePct), commission: "3", other: "2", fixed: "15", margin: "10" });
  const { r, e } = attempt(() => S.pricing({ cost: f.n("cost"), taxesPct: f.n("taxes"), cardFeePct: f.n("card"), commissionPct: f.n("commission"), otherVariablePct: f.n("other"), fixedExpensePct: f.n("fixed"), desiredMarginPct: f.n("margin") }));
  return (
    <Shell title="Precificação" desc="Preço que cobre custo, impostos, taxas, comissões, rateio de despesas fixas e o lucro desejado (todos os % sobre o preço de venda).">
      <Grid>
        <Field label="Custo da peça (R$)"><Input {...f.bind("cost")} /></Field>
        <Field label="Impostos (%)" hint="Simples: alíquota efetiva"><Input {...f.bind("taxes")} /></Field>
        <Field label="Taxa de cartão (%)"><Input {...f.bind("card")} /></Field>
        <Field label="Comissão (%)"><Input {...f.bind("commission")} /></Field>
        <Field label="Outras variáveis (%)" hint="embalagem, frete…"><Input {...f.bind("other")} /></Field>
        <Field label="Despesas fixas (% do faturamento)"><Input {...f.bind("fixed")} /></Field>
        <Field label="Lucro desejado (%)"><Input {...f.bind("margin")} /></Field>
      </Grid>
      <Result error={e} items={r ? [
        { label: "Preço de venda", value: formatBRL(r.price), strong: true }, { label: "Markup", value: `${r.markup.toFixed(2).replace(".", ",")}x` },
        { label: "Margem de contribuição por peça", value: formatBRL(r.contributionMargin) }, { label: "Lucro por peça", value: formatBRL(r.profit), tone: "success" },
        { label: "Impostos + taxa + comissão", value: formatBRL(r.taxes + r.cardFee + r.commission) }, { label: "Rateio de fixas", value: formatBRL(r.fixedShare) },
      ] : []} note="Fórmula: preço = custo ÷ (1 − soma dos percentuais). Markup multiplicador sobre o custo não garante a margem se os percentuais mudarem." />
    </Shell>
  );
}

function Markup() {
  const f = useNums({ cost: "40", price: "99,90", markup: "2,5" });
  const a = attempt(() => S.markupFromPrice(f.n("cost"), f.n("price")));
  const b = attempt(() => S.priceFromMarkup(f.n("cost"), f.n("markup")));
  return (
    <Shell title="Markup" desc="Converta entre preço, markup e margem bruta.">
      <Grid>
        <Field label="Custo (R$)"><Input {...f.bind("cost")} /></Field>
        <Field label="Preço de venda (R$)"><Input {...f.bind("price")} /></Field>
        <Field label="Ou markup desejado (x)"><Input {...f.bind("markup")} /></Field>
      </Grid>
      <div className="grid gap-3 lg:grid-cols-2">
        <Result error={a.e} items={a.r ? [{ label: "Markup do preço informado", value: `${a.r.markup.toFixed(2).replace(".", ",")}x`, strong: true }, { label: "Margem bruta", value: pct(a.r.grossMarginPct) }, { label: "Lucro bruto por peça", value: formatBRL(a.r.grossProfit) }] : []} />
        <Result error={b.e} items={b.r ? [{ label: "Preço com o markup", value: formatBRL(b.r.price), strong: true }, { label: "Margem bruta", value: pct(b.r.grossMarginPct) }] : []}
          note="Margem bruta ainda não desconta impostos, taxas e comissões. Use a Precificação para o preço completo." />
      </div>
    </Shell>
  );
}

function Contribution({ d }: { d: SimDefaults }) {
  const f = useNums({ price: "99,90", cost: "42", variable: num(6 + d.cardFeePct), qty: "100" });
  const { r, e } = attempt(() => S.contributionMargin(f.n("price"), f.n("cost"), f.n("variable"), f.n("qty")));
  return (
    <Shell title="Margem de contribuição" desc="Quanto cada venda sobra para pagar as despesas fixas e gerar lucro.">
      <Grid>
        <Field label="Preço (R$)"><Input {...f.bind("price")} /></Field>
        <Field label="Custo (R$)"><Input {...f.bind("cost")} /></Field>
        <Field label="Despesas variáveis (% do preço)"><Input {...f.bind("variable")} /></Field>
        <Field label="Quantidade"><Input {...f.bind("qty")} /></Field>
      </Grid>
      <Result error={e} items={r ? [{ label: "Margem por peça", value: formatBRL(r.unit), strong: true, tone: r.unit < 0 ? "danger" : undefined }, { label: "Margem %", value: pct(r.pct) }, { label: "Margem total", value: formatBRL(r.total) }, { label: "Variáveis por peça", value: formatBRL(r.variable) }] : []} />
    </Shell>
  );
}

function Promo({ d }: { d: SimDefaults }) {
  const f = useNums({ cost: "40", price: "100", discount: "20", taxes: "6", card: num(d.cardFeePct), commission: "3", other: "0", target: "15" });
  const { r, e } = attempt(() => S.promotion({ cost: f.n("cost"), originalPrice: f.n("price"), discountPct: f.n("discount"), taxesPct: f.n("taxes"), cardFeePct: f.n("card"), commissionPct: f.n("commission"), otherVariablePct: f.n("other"), desiredMarginPct: f.n("target") }));
  return (
    <Shell title="Descontos promocionais" desc="Resultado da venda com desconto e o desconto máximo que ainda preserva a margem desejada.">
      <Grid>
        <Field label="Custo (R$)"><Input {...f.bind("cost")} /></Field>
        <Field label="Preço original (R$)"><Input {...f.bind("price")} /></Field>
        <Field label="Desconto (%)"><Input {...f.bind("discount")} /></Field>
        <Field label="Margem desejada após desconto (%)"><Input {...f.bind("target")} /></Field>
        <Field label="Impostos (%)"><Input {...f.bind("taxes")} /></Field>
        <Field label="Taxa de cartão (%)"><Input {...f.bind("card")} /></Field>
        <Field label="Comissão (%)"><Input {...f.bind("commission")} /></Field>
        <Field label="Outras variáveis (%)"><Input {...f.bind("other")} /></Field>
      </Grid>
      <Result error={e} items={r ? [
        { label: "Preço promocional", value: formatBRL(r.after.price), strong: true },
        { label: "Resultado por peça", value: `${formatBRL(r.after.result)} (antes ${formatBRL(r.before.result)})`, tone: r.after.result < 0 ? "danger" : undefined },
        { label: "Margem após desconto", value: `${pct(r.after.marginPct)} (antes ${pct(r.before.marginPct)})`, tone: r.meetsMargin ? "success" : "danger" },
        { label: "Desconto máximo para a margem desejada", value: pct(r.maxDiscountPct), strong: true },
        { label: "Preço mínimo", value: r.minPrice === null ? "—" : formatBRL(r.minPrice) },
        { label: "Vendas necessárias para manter o lucro total", value: r.volumeFactor === null ? "impossível (prejuízo por peça)" : `${r.volumeFactor.toFixed(2).replace(".", ",")}x o volume normal`, tone: r.volumeFactor === null || r.volumeFactor > 1.5 ? "danger" : undefined },
      ] : []} note={r?.losesMoney ? "Com este desconto cada venda dá prejuízo. Promoção só faz sentido como estratégia consciente (queima de estoque parado, captação de clientes)." : "Desconto máximo = 1 − preço mínimo ÷ preço original, onde preço mínimo = custo ÷ (1 − variáveis − margem desejada)."} />
    </Shell>
  );
}

function BreakEven({ d }: { d: SimDefaults }) {
  const f = useNums({ fixed: d.fixedMonthly ? num(d.fixedMonthly) : "30000", mc: d.mcPct ? num(d.mcPct) : "40", days: String(d.workingDays), ticket: d.avgTicket ? num(d.avgTicket) : "150" });
  const { r, e } = attempt(() => S.breakEven(f.n("fixed"), f.n("mc"), f.n("days") || 26, f.n("ticket") || undefined));
  return (
    <Shell title="Ponto de equilíbrio" desc="Faturamento mínimo para cobrir as despesas fixas (lucro zero).">
      <Grid>
        <Field label="Despesas fixas mensais (R$)" hint={d.fixedMonthly ? "média real dos últimos 3 meses" : undefined}><Input {...f.bind("fixed")} /></Field>
        <Field label="Margem de contribuição (%)" hint={d.mcPct ? "real dos últimos 3 meses" : undefined}><Input {...f.bind("mc")} /></Field>
        <Field label="Dias de funcionamento"><Input {...f.bind("days")} /></Field>
        <Field label="Ticket médio (R$)"><Input {...f.bind("ticket")} /></Field>
      </Grid>
      <Result error={e} items={r ? [{ label: "Faturamento de equilíbrio", value: formatBRL(r.revenue), strong: true }, { label: "Por dia", value: formatBRL(r.perDay) }, { label: "Vendas no mês", value: r.sales ? String(r.sales) : "—" }] : []} />
    </Shell>
  );
}

function Target({ d }: { d: SimDefaults }) {
  const f = useNums({ fixed: d.fixedMonthly ? num(d.fixedMonthly) : "30000", profit: "10000", mc: d.mcPct ? num(d.mcPct) : "40", ticket: d.avgTicket ? num(d.avgTicket) : "150", days: String(d.workingDays) });
  const { r, e } = attempt(() => S.revenueTarget({ fixedMonthly: f.n("fixed"), desiredProfit: f.n("profit"), contributionMarginPct: f.n("mc"), averageTicket: f.n("ticket") || undefined, workingDays: f.n("days") || 26 }));
  return (
    <Shell title="Meta de faturamento" desc="Quanto faturar para pagar as fixas e atingir o lucro desejado.">
      <Grid>
        <Field label="Despesas fixas (R$)"><Input {...f.bind("fixed")} /></Field>
        <Field label="Lucro desejado no mês (R$)"><Input {...f.bind("profit")} /></Field>
        <Field label="Margem de contribuição (%)"><Input {...f.bind("mc")} /></Field>
        <Field label="Ticket médio (R$)"><Input {...f.bind("ticket")} /></Field>
        <Field label="Dias de funcionamento"><Input {...f.bind("days")} /></Field>
      </Grid>
      <Result error={e} items={r ? [{ label: "Meta de faturamento", value: formatBRL(r.revenue), strong: true }, { label: "Por dia", value: formatBRL(r.perDay) }, { label: "Vendas no mês", value: r.sales ? String(r.sales) : "—" }, { label: "Vendas por dia", value: r.salesPerDay ? String(r.salesPerDay) : "—" }] : []}
        note="Com margem de contribuição de 40%, cada R$ 1.000 de despesa fixa a mais exige R$ 2.500 de faturamento a mais." />
    </Shell>
  );
}

function Loan() {
  const f = useNums({ principal: "50000", rate: "2,5", months: "24", fees: "800" });
  const [system, setSystem] = React.useState<"price" | "sac">("price");
  const { r, e } = attempt(() => S.loan({ principal: f.n("principal"), monthlyRatePct: f.n("rate"), months: Math.round(f.n("months")), system, upfrontFees: f.n("fees") }));
  return (
    <Shell title="Empréstimos" desc="Parcelas, juros totais e custo efetivo total (CET) incluindo tarifas e IOF cobrados na contratação.">
      <Grid>
        <Field label="Valor (R$)"><Input {...f.bind("principal")} /></Field>
        <Field label="Juros (% a.m.)"><Input {...f.bind("rate")} /></Field>
        <Field label="Prazo (meses)"><Input {...f.bind("months")} /></Field>
        <Field label="Tarifas + IOF na contratação (R$)"><Input {...f.bind("fees")} /></Field>
        <Field label="Sistema"><NativeSelect value={system} onChange={(e) => setSystem(e.target.value as never)}><option value="price">Price</option><option value="sac">SAC</option></NativeSelect></Field>
      </Grid>
      <Result error={e} items={r ? [{ label: system === "price" ? "Parcela" : "1ª parcela", value: formatBRL(r.firstPayment), strong: true }, { label: "Última parcela", value: formatBRL(r.lastPayment) },
        { label: "Juros totais", value: formatBRL(r.totalInterest), tone: "danger" }, { label: "Total pago", value: formatBRL(r.totalPaid) },
        { label: "CET mensal", value: pct(r.cetMonthlyPct, 2) }, { label: "CET anual", value: pct(r.cetYearlyPct, 1) }] : []}
        note="Compare pelo CET, não pela taxa nominal. Empréstimo para cobrir prejuízo operacional só adia o problema." />
      {r && (
        <details className="text-sm"><summary className="cursor-pointer text-muted">Ver cronograma</summary>
          <div className="mt-2 max-h-72 overflow-auto rounded border border-border"><table className="w-full text-[12px]"><thead className="sticky top-0 bg-surface-2 text-left"><tr><th className="px-2 py-1">#</th><th className="px-2 py-1 text-right">Parcela</th><th className="px-2 py-1 text-right">Juros</th><th className="px-2 py-1 text-right">Amortização</th><th className="px-2 py-1 text-right">Saldo</th></tr></thead>
            <tbody className="divide-y divide-border">{r.schedule.map((x) => <tr key={x.n}><td className="px-2 py-1">{x.n}</td><td className="px-2 py-1 text-right tabular">{formatBRL(x.payment)}</td><td className="px-2 py-1 text-right tabular">{formatBRL(x.interest)}</td><td className="px-2 py-1 text-right tabular">{formatBRL(x.principal)}</td><td className="px-2 py-1 text-right tabular">{formatBRL(x.balance)}</td></tr>)}</tbody></table></div>
        </details>
      )}
    </Shell>
  );
}

function Anticipation({ d }: { d: SimDefaults }) {
  const f = useNums({ amount: "10000", installments: "3", rate: num(d.anticipationPct || 1.99) });
  const n = Math.max(1, Math.min(12, Math.round(f.n("installments"))));
  const { r, e } = attempt(() => S.anticipation(Array.from({ length: n }, (_, i) => ({ amount: f.n("amount") / n, days: 30 * (i + 1) })), f.n("rate")));
  return (
    <Shell title="Antecipação de recebíveis" desc="Quanto custa receber hoje vendas parceladas no cartão.">
      <Grid>
        <Field label="Valor líquido a receber (R$)"><Input {...f.bind("amount")} /></Field>
        <Field label="Em quantas parcelas mensais"><Input {...f.bind("installments")} /></Field>
        <Field label="Taxa de antecipação (% a.m.)" hint={d.anticipationPct ? "da sua operadora" : undefined}><Input {...f.bind("rate")} /></Field>
      </Grid>
      <Result error={e} items={r ? [{ label: "Valor recebido hoje", value: formatBRL(r.net), strong: true }, { label: "Custo da antecipação", value: formatBRL(r.discount), tone: "danger" },
        { label: "Prazo médio antecipado", value: `${Math.round(r.avgDays)} dias` }, { label: "Custo efetivo mensal", value: pct(r.effectiveMonthlyPct, 2) }] : []}
        note="Antecipar rotineiramente é sinal de capital de giro insuficiente. Compare o custo efetivo com o CET de um empréstimo de capital de giro." />
    </Shell>
  );
}

function WorkingCapital() {
  const f = useNums({ revenue: "100000", cmv: "50", pmr: "35", pme: "90", pmp: "60", cash: "20000" });
  const { r, e } = attempt(() => S.workingCapital({ monthlyRevenue: f.n("revenue"), cmvPct: f.n("cmv"), receivableDays: f.n("pmr"), inventoryDays: f.n("pme"), payableDays: f.n("pmp"), cash: f.n("cash") }));
  return (
    <Shell title="Capital de giro" desc="Dinheiro necessário para financiar estoque e vendas a prazo enquanto os fornecedores não são pagos.">
      <Grid>
        <Field label="Faturamento mensal (R$)"><Input {...f.bind("revenue")} /></Field>
        <Field label="CMV (% do faturamento)"><Input {...f.bind("cmv")} /></Field>
        <Field label="Prazo médio de recebimento (dias)" hint="cartão parcelado eleva"><Input {...f.bind("pmr")} /></Field>
        <Field label="Prazo médio de estoque (dias)"><Input {...f.bind("pme")} /></Field>
        <Field label="Prazo médio de pagamento (dias)"><Input {...f.bind("pmp")} /></Field>
        <Field label="Caixa disponível (R$)"><Input {...f.bind("cash")} /></Field>
      </Grid>
      <Result error={e} items={r ? [{ label: "Necessidade de capital de giro", value: formatBRL(r.need), strong: true }, { label: "Falta (−) / sobra (+)", value: formatBRL(-r.gap), tone: r.gap > 0 ? "danger" : "success" },
        { label: "Ciclo financeiro", value: `${r.cashCycle} dias` }, { label: "A receber + estoque − fornecedores", value: `${formatBRL(r.receivables)} + ${formatBRL(r.inventory)} − ${formatBRL(r.payables)}` }] : []}
        note="Em moda infantil, estoque parado de coleção passada é o maior consumidor de giro. Reduzir 30 dias de estoque libera CMV diário × 30 em caixa." />
    </Shell>
  );
}

function Investment() {
  const f = useNums({ amount: "30000", gain: "2500", months: "36", rate: "1" });
  const { r, e } = attempt(() => S.investment({ amount: f.n("amount"), monthlyCashGain: f.n("gain"), months: Math.round(f.n("months")), monthlyDiscountPct: f.n("rate") }));
  return (
    <Shell title="Investimentos" desc="Reforma, vitrine, e-commerce, equipamento: retorno, payback e valor presente.">
      <Grid>
        <Field label="Investimento (R$)"><Input {...f.bind("amount")} /></Field>
        <Field label="Ganho de caixa mensal (R$)" hint="lucro adicional, não faturamento"><Input {...f.bind("gain")} /></Field>
        <Field label="Horizonte (meses)"><Input {...f.bind("months")} /></Field>
        <Field label="Custo de oportunidade (% a.m.)"><Input {...f.bind("rate")} /></Field>
      </Grid>
      <Result error={e} items={r ? [{ label: "Payback simples", value: r.paybackMonths ? `${r.paybackMonths} meses` : "não se paga no horizonte", strong: true, tone: r.paybackMonths ? undefined : "danger" },
        { label: "Payback descontado", value: r.discountedPaybackMonths ? `${r.discountedPaybackMonths} meses` : "—" }, { label: "VPL", value: formatBRL(r.npv), tone: r.npv < 0 ? "danger" : "success" },
        { label: "TIR mensal", value: pct(r.irrMonthlyPct, 2) }, { label: "ROI no horizonte", value: pct(r.roiPct) }] : []}
        note="VPL negativo: o dinheiro rende mais aplicado na taxa de oportunidade. O ganho mensal deve ser lucro incremental realista, não faturamento." />
    </Shell>
  );
}

function Hiring({ d }: { d: SimDefaults }) {
  const f = useNums({ salary: "1900", vt: "220", vr: "350", other: "0", mc: d.mcPct ? num(d.mcPct) : "40", extra: "" });
  const [regime, setRegime] = React.useState<"simples" | "presumido">("simples");
  const { r, e } = attempt(() => S.hiring({ salary: f.n("salary"), regime, transportVoucher: f.n("vt"), mealVoucher: f.n("vr"), otherBenefits: f.n("other"), contributionMarginPct: f.n("mc"), expectedExtraRevenue: f.v.extra ? f.n("extra") : undefined }));
  return (
    <Shell title="Contratação de colaboradores" desc="Custo mensal real de um CLT e quanto ele precisa gerar de vendas para se pagar. Percentuais são premissas; confirme com a contabilidade.">
      <Grid>
        <Field label="Salário (R$)"><Input {...f.bind("salary")} /></Field>
        <Field label="Regime tributário"><NativeSelect value={regime} onChange={(e) => setRegime(e.target.value as never)}><option value="simples">Simples Nacional</option><option value="presumido">Lucro Presumido / Real</option></NativeSelect></Field>
        <Field label="Vale-transporte (R$/mês)"><Input {...f.bind("vt")} /></Field>
        <Field label="Vale-refeição (R$/mês)"><Input {...f.bind("vr")} /></Field>
        <Field label="Outros benefícios (R$)"><Input {...f.bind("other")} /></Field>
        <Field label="Margem de contribuição (%)"><Input {...f.bind("mc")} /></Field>
        <Field label="Vendas extras esperadas (R$/mês)" hint="opcional"><Input {...f.bind("extra")} /></Field>
      </Grid>
      <Result error={e} items={r ? [
        { label: "Custo mensal total", value: formatBRL(r.monthlyCost), strong: true }, { label: "Multiplicador sobre o salário", value: `${r.multiplier.toFixed(2).replace(".", ",")}x` },
        { label: "Faturamento extra para se pagar", value: r.breakEvenRevenue === null ? "—" : formatBRL(r.breakEvenRevenue) },
        { label: "Resultado com as vendas extras", value: r.extraResult === null ? "—" : formatBRL(r.extraResult), tone: r.extraResult !== null && r.extraResult < 0 ? "danger" : "success" },
        { label: "FGTS + provisões (férias, 13º)", value: formatBRL(r.items.fgts + r.items.vacation + r.items.thirteenth + r.items.fgtsProvisions) },
        { label: "INSS patronal", value: formatBRL(r.items.employerInss) },
      ] : []} note="Simples (Anexo I): INSS patronal já incluído no DAS. VT com desconto legal de até 6% do salário. Não inclui rescisão, uniforme e treinamento." />
    </Shell>
  );
}
