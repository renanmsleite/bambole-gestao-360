import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, todayISO } from "@/lib/format";
import { addDaysISO, addMonthsISO, monthEnd, monthStart } from "@/lib/people";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { loadSellers } from "@/modules/equipe/queries";
import { PeopleFormButton } from "@/modules/equipe/ui/form";
import { CloseCommissionButton, ReopenCommissionButton } from "@/modules/equipe/ui/controls";

export const metadata: Metadata = { title: "Comissões" };
type C = { seller_id: string; seller_name: string; user_id: string | null; gross_sales: number; returns_value: number; base_value: number; commission_pct: number; commission_value: number;
  goal_amount: number | null; goal_met: boolean; bonus_pct: number; bonus_value: number; total_value: number; closing_id: string | null; financial_entry_id: string | null; paid: boolean };

export default async function CommissionsPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const sp = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  const today = todayISO(), current = monthStart(today);
  const month = /^\d{4}-\d{2}$/.test(sp.mes ?? "") ? `${sp.mes}-01` : addMonthsISO(current, -1);
  const [{ data, error }, sellers] = await Promise.all([supabase.rpc("compute_commissions", { p_org: s.org.id, p_month: month }), loadSellers(s.org.id)]);
  if (error) return <EmptyState title="Não foi possível calcular" description={error.message} />;
  const rows = (data ?? []) as C[];
  const P = s.permissions, canClose = can(P, "equipe.remuneracao", "edit"), all = can(P, "equipe.remuneracao"), open = month >= current;
  const total = rows.reduce((a, r) => a + Number(r.total_value), 0);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
        <div className="flex items-center gap-2"><Link href={`?mes=${addMonthsISO(month, -1).slice(0, 7)}`} className="rounded-md border border-border px-2 py-1 hover:bg-surface-2">←</Link>
          <span className="font-medium">{month.slice(5, 7)}/{month.slice(0, 4)}</span>{month < current && <Link href={`?mes=${addMonthsISO(month, 1).slice(0, 7)}`} className="rounded-md border border-border px-2 py-1 hover:bg-surface-2">→</Link>}
          {open && <Badge variant="warning">mês em andamento — prévia</Badge>}</div>
        {!all && <span className="text-[12px] text-muted">Você vê apenas a sua comissão.</span>}
      </div>
      {rows.length === 0 ? <EmptyState title="Nada a mostrar" description={all ? "Cadastre vendedores com percentual de comissão em Comercial › Cadastros." : "Você não está vinculado a um vendedor no Comercial."} /> : (
        <Card><CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[900px] text-[12px]"><thead className="border-b border-border text-right text-muted"><tr><th className="px-3 py-2 text-left">Vendedor</th>
            <th className="px-2">Vendas</th><th className="px-2">Devoluções</th><th className="px-2">Base</th><th className="px-2">%</th><th className="px-2">Comissão</th><th className="px-2">Meta</th><th className="px-2">Bônus</th><th className="px-2">Total</th><th className="px-3 text-left">Situação</th><th /></tr></thead>
            <tbody className="divide-y divide-border text-right tabular">{rows.map((r) => (
              <tr key={r.seller_id}><td className="px-3 py-2 text-left font-medium">{r.seller_name}</td><td className="px-2">{formatBRL(r.gross_sales)}</td><td className="px-2">{Number(r.returns_value) ? `−${formatBRL(r.returns_value)}` : "—"}</td>
                <td className="px-2">{formatBRL(r.base_value)}</td><td className="px-2">{Number(r.commission_pct).toLocaleString("pt-BR")}%</td><td className="px-2">{formatBRL(r.commission_value)}</td>
                <td className="px-2">{r.goal_amount ? <>{formatBRL(r.goal_amount)}<span className={`block text-[10px] ${r.goal_met ? "text-success" : "text-muted"}`}>{r.goal_met ? "batida" : "não batida"}</span></> : "—"}</td>
                <td className="px-2">{Number(r.bonus_value) ? `${formatBRL(r.bonus_value)} (${Number(r.bonus_pct).toLocaleString("pt-BR")}%)` : "—"}</td><td className="px-2 font-medium">{formatBRL(r.total_value)}</td>
                <td className="px-3 text-left">{r.closing_id ? <Badge variant={r.paid ? "success" : "info"}>{r.paid ? "Paga" : r.financial_entry_id ? "Fechada · a pagar" : "Fechada"}</Badge> : <Badge variant="outline">{open ? "Prévia" : "Em aberto"}</Badge>}</td>
                <td className="px-3 text-right">{canClose && !open && (r.closing_id ? (!r.paid && <ReopenCommissionButton id={r.closing_id} />)
                  : <CloseCommissionButton sellerId={r.seller_id} month={month} name={r.seller_name} total={formatBRL(r.total_value)} canFinance={can(P, "financeiro", "create")} defaultDue={addDaysISO(monthEnd(month), 5)} />)}</td></tr>))}</tbody>
            {rows.length > 1 && <tfoot className="border-t border-border text-right font-medium"><tr><td className="px-3 py-2 text-left">Total</td><td colSpan={7} /><td className="px-2 tabular">{formatBRL(total)}</td><td colSpan={2} /></tr></tfoot>}</table>
        </CardContent></Card>)}
      <div className="grid gap-3 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Como é calculado</CardTitle></CardHeader>
          <CardContent className="grid gap-1 pt-2 text-[12px] text-muted">
            <p>Base = vendas concluídas do vendedor no mês − devoluções registradas no mês sobre vendas dele (trocas não reduzem).</p>
            <p>Comissão = base × % do vendedor. Bônus = base × % de bônus, quando a meta mensal do vendedor (Comercial › Metas) é batida.</p>
            <p>Fechar congela os valores e, se você escolher, cria a conta a pagar em Financeiro (Comissões de vendas). Só dá para desfazer enquanto não estiver paga.</p>
            <p>Cálculo gerencial. Reflexos em folha, DSR, férias, 13º e encargos são responsabilidade da contabilidade.</p></CardContent></Card>
        {can(P, "comercial", "edit") && sellers.length > 0 && <Card><CardHeader><CardTitle>Regras por vendedor</CardTitle></CardHeader>
          <CardContent className="pt-2"><ul className="divide-y divide-border text-[13px]">{sellers.filter((x) => x.active).map((x) => <li key={x.id} className="flex items-center justify-between py-1.5">
            <span>{x.name} <span className="text-[12px] text-muted">· {Number(x.commission_pct).toLocaleString("pt-BR")}%{Number(x.commission_bonus_pct) ? ` + ${Number(x.commission_bonus_pct).toLocaleString("pt-BR")}% ao bater a meta` : ""}</span></span>
            <PeopleFormButton action="sellerCommission" title={`Comissão de ${x.name}`} columns={1} row={x as unknown as Record<string, unknown> & { id: string }}
              fields={[{ name: "commission_pct", label: "Comissão (%)", type: "number" }, { name: "commission_bonus_pct", label: "Bônus ao bater a meta mensal (%)", type: "number", hint: "0 = sem bônus" }]} trigger={<Button size="sm" variant="ghost">Editar</Button>} /></li>)}</ul></CardContent></Card>}
      </div>
    </div>
  );
}
