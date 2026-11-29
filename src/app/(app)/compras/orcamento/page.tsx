import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { formatBRL, formatMonthLabel, todayISO, toNumber } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";
import { NativeSelect } from "@/components/ui/input";
import { SectionTitle } from "@/modules/central/kpi";
import { loadOtb } from "@/modules/compras/queries";
import { OtbCard } from "@/modules/compras/ui/otb-card";
import { BudgetGrid, OtbParams } from "@/modules/compras/ui/budget-grid";

export const metadata: Metadata = { title: "Orçamento e Open to Buy" };
const one = <T,>(x: T | T[] | null) => (Array.isArray(x) ? x[0] : x) ?? null;

export default async function BudgetPage({ searchParams }: { searchParams: Promise<{ meses?: string }> }) {
  const s = await getSession();
  const { meses } = await searchParams;
  const horizon = [1, 2, 3, 4, 6].includes(Number(meses)) ? Number(meses) : 3;
  const today = todayISO();
  const months = Array.from({ length: horizon }, (_, i) => new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1 + i, 1)).toISOString().slice(0, 10));
  const supabase = await createClient();
  const [otb, org, brands, budgets, items] = await Promise.all([
    loadOtb(s.org.id, horizon),
    supabase.from("organizations").select("otb_coverage_months, otb_default_cmv_pct").eq("id", s.org.id).single(),
    supabase.from("brands").select("id, name").eq("org_id", s.org.id).eq("active", true).order("name"),
    supabase.from("purchase_budgets").select("month, brand_id, amount").eq("org_id", s.org.id).gte("month", months[0]!).lte("month", months[months.length - 1]!),
    supabase.from("purchase_order_items").select("brand_id, total, purchase_orders!inner(order_date, status, total, subtotal, discount_amount, freight)").eq("org_id", s.org.id)
      .in("purchase_orders.status", ["aprovado", "parcialmente_recebido", "recebido"]).gte("purchase_orders.order_date", months[0]!).limit(50000),
  ]);
  const key = (m: string, b: string | null) => `${m}|${b ?? "geral"}`;
  const budgetMap = Object.fromEntries((budgets.data ?? []).map((b) => [key(b.month, b.brand_id), Number(b.amount)]));
  const committed: Record<string, number> = {};
  for (const i of items.data ?? []) {
    const po = one(i.purchase_orders as unknown as { order_date: string });
    const m = po!.order_date.slice(0, 7) + "-01";
    committed[key(m, i.brand_id)] = (committed[key(m, i.brand_id)] ?? 0) + Number(i.total);
    committed[key(m, null)] = (committed[key(m, null)] ?? 0) + Number(i.total);
  }
  return (
    <div>
      <div className="mb-3 flex items-center justify-end gap-2 text-sm">
        <span className="text-muted">Horizonte</span>
        <form><NativeSelect name="meses" defaultValue={String(horizon)} className="h-8 w-36" aria-label="Horizonte em meses">
          {[1, 2, 3, 4, 6].map((n) => <option key={n} value={n}>{n} {n > 1 ? "meses" : "mês"}</option>)}</NativeSelect>
          <button type="submit" className="ml-2 text-[13px] underline">Aplicar</button></form>
      </div>
      {otb ? (
        <div className="grid gap-3 lg:grid-cols-[1fr_360px]">
          <OtbCard otb={otb} />
          <div className="grid content-start gap-3">
            <div className="rounded-lg border border-border bg-surface p-4">
              <p className="text-[12px] text-muted">Orçamento de compras no horizonte</p>
              <p className="mt-1 text-lg font-semibold tabular">{formatBRL(otb.orcamento)}</p>
              <p className="text-[12px] text-subtle">comprometido {formatBRL(otb.comprometido)} · saldo {formatBRL(toNumber(otb.orcamento) - toNumber(otb.comprometido))}</p>
            </div>
            <div className="rounded-lg border border-border bg-surface p-4">
              <p className="mb-1 text-[12px] text-muted">Vendas previstas por mês</p>
              {otb.mensal.map((m) => <p key={m.month} className="flex justify-between text-[13px]"><span>{formatMonthLabel(m.month)}</span>
                <span className="tabular">{formatBRL(m.vendas_previstas)} <span className="text-[11px] text-subtle">{m.fonte === "meta" ? "meta" : m.fonte === "media_3m" ? "média 3m" : "sem base"}</span></span></p>)}
            </div>
            <OtbParams coverage={Number(org.data?.otb_coverage_months ?? 2)} cmvPct={Number(org.data?.otb_default_cmv_pct ?? 50)} canEdit={can(s.permissions, "compras", "edit")} />
          </div>
        </div>
      ) : <EmptyState title="Não foi possível calcular o Open to Buy" />}
      <SectionTitle>Orçamento de compras por marca</SectionTitle>
      <p className="mb-3 text-[13px] text-muted">Comprometido = itens de pedidos aprovados com data de pedido no mês. A primeira linha é o teto geral do mês; as demais distribuem por marca.</p>
      <BudgetGrid months={months} brands={brands.data ?? []} budgets={budgetMap} committed={committed} canEdit={can(s.permissions, "compras", "edit")} />
    </div>
  );
}
