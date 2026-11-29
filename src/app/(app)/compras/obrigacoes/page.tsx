import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { formatBRL, formatDate, todayISO } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";
import { Kpi, SectionTitle } from "@/modules/central/kpi";
import { TwoSeriesBars } from "@/modules/financeiro/ui/charts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/modules/financeiro/ui/status";

export const metadata: Metadata = { title: "Obrigações financeiras" };

export default async function ObligationsPage() {
  const s = await getSession();
  if (!can(s.permissions, "financeiro")) return <EmptyState title="Sem acesso ao financeiro" description="As obrigações com fornecedores vêm das contas a pagar. Peça acesso de leitura ao Financeiro." />;
  const today = todayISO();
  const supabase = await createClient();
  const { data } = await supabase.from("v_financial_entries").select("id, description, supplier_id, supplier_name, due_date, open_amount, amount, display_status, purchase_order_id, purchase_order_code")
    .eq("org_id", s.org.id).eq("kind", "pagar").not("supplier_id", "is", null).in("status", ["pendente", "parcial"]).order("due_date").limit(5000);
  const rows = (data ?? []).map((r) => ({ ...r, open_amount: Number(r.open_amount) }));
  const bySup = new Map<string, { id: string; name: string; open: number; overdue: number; next: string | null; count: number }>();
  for (const r of rows) {
    const c = bySup.get(r.supplier_id!) ?? { id: r.supplier_id!, name: r.supplier_name ?? "—", open: 0, overdue: 0, next: null, count: 0 };
    c.open += r.open_amount; c.count++;
    if (r.display_status === "vencida") c.overdue += r.open_amount; else if (!c.next || r.due_date < c.next) c.next = r.due_date;
    bySup.set(r.supplier_id!, c);
  }
  const months = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1 + i, 1)).toISOString().slice(0, 10));
  const sched = months.map((m) => ({ month: m, pedidos: rows.filter((r) => r.due_date.slice(0, 7) === m.slice(0, 7) && r.purchase_order_id).reduce((a, r) => a + r.open_amount, 0),
    outros: rows.filter((r) => r.due_date.slice(0, 7) === m.slice(0, 7) && !r.purchase_order_id).reduce((a, r) => a + r.open_amount, 0) }));
  const total = rows.reduce((a, r) => a + r.open_amount, 0), overdue = rows.filter((r) => r.display_status === "vencida").reduce((a, r) => a + r.open_amount, 0);
  const in30 = rows.filter((r) => r.due_date >= today && r.due_date <= new Date(Date.parse(today + "T12:00:00Z") + 30 * 864e5).toISOString().slice(0, 10)).reduce((a, r) => a + r.open_amount, 0);
  return (
    <div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Total a pagar a fornecedores" value={formatBRL(total)} />
        <Kpi label="Vencido" value={formatBRL(overdue)} tone={overdue > 0 ? "danger" : undefined} />
        <Kpi label="Próximos 30 dias" value={formatBRL(in30)} />
        <Kpi label="Gerado por pedidos de compra" value={formatBRL(rows.filter((r) => r.purchase_order_id).reduce((a, r) => a + r.open_amount, 0))} />
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_420px]">
        <Card><CardHeader><div><CardTitle>Cronograma de pagamentos</CardTitle><CardDescription>Próximos 6 meses · vencidos não incluídos</CardDescription></div></CardHeader>
          <CardContent><TwoSeriesBars data={sched} a={{ key: "pedidos", label: "Pedidos de compra", color: "var(--chart-1)" }} b={{ key: "outros", label: "Outras contas de fornecedores", color: "var(--chart-4)" }} /></CardContent></Card>
        <Card><CardHeader><CardTitle>Por fornecedor</CardTitle></CardHeader>
          <CardContent className="pt-2">
            {bySup.size === 0 ? <p className="text-[13px] text-muted">Nada em aberto.</p> : (
              <ul className="divide-y divide-border">{[...bySup.values()].sort((a, b) => b.open - a.open).map((x) => (
                <li key={x.id} className="flex items-center gap-2 py-2 text-[13px]"><Link href={`/compras/fornecedores/${x.id}`} className="flex-1 truncate hover:underline">{x.name}</Link>
                  <span className="text-[11px] text-subtle">{x.next ? `próx. ${formatDate(x.next)}` : ""}</span>
                  {x.overdue > 0 && <span className="tabular text-danger">{formatBRL(x.overdue)} venc.</span>}<span className="w-24 text-right font-medium tabular">{formatBRL(x.open)}</span></li>
              ))}</ul>
            )}
          </CardContent></Card>
      </div>
      <SectionTitle aside={<Link href="/financeiro/contas-a-pagar" className="text-[13px] underline">Pagar no Financeiro</Link>}>Contas em aberto</SectionTitle>
      {rows.length === 0 ? <EmptyState compact title="Nenhuma obrigação em aberto com fornecedores" /> : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-surface-2/60 text-left text-[12px] text-muted"><tr><th className="px-3 py-2.5 font-medium">Vencimento</th><th className="px-3 py-2.5 font-medium">Fornecedor</th><th className="px-3 py-2.5 font-medium">Descrição</th><th className="px-3 py-2.5 font-medium">Pedido</th><th className="px-3 py-2.5 text-right font-medium">Em aberto</th><th className="px-3 py-2.5 font-medium">Status</th></tr></thead>
            <tbody className="divide-y divide-border bg-surface">
              {rows.slice(0, 200).map((r) => (
                <tr key={r.id}><td className="px-3 py-2.5 tabular">{formatDate(r.due_date)}</td><td className="px-3 py-2.5">{r.supplier_name}</td><td className="max-w-72 truncate px-3 py-2.5">{r.description}</td>
                  <td className="px-3 py-2.5">{r.purchase_order_id ? <Link href={`/compras/pedidos/${r.purchase_order_id}`} className="hover:underline">{r.purchase_order_code}</Link> : "—"}</td>
                  <td className="px-3 py-2.5 text-right tabular">{formatBRL(r.open_amount)}</td><td className="px-3 py-2.5"><StatusBadge status={r.display_status} /></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-[12px] text-subtle">Compras não registra pagamentos: a baixa é feita no Financeiro por quem tem permissão, com comprovante e conciliação.</p>
    </div>
  );
}
