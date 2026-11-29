import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { formatBRL, formatDate } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Kpi } from "@/modules/central/kpi";

export const metadata: Metadata = { title: "Renegociações" };

export default async function RenegotiationsPage() {
  const s = await getSession();
  if (!can(s.permissions, "financeiro.endividamento")) return <EmptyState title="Sem acesso" />;
  const supabase = await createClient();
  const [{ data: rens }, { data: children }] = await Promise.all([
    supabase.from("renegotiations").select("id, creditor, original_open, new_total, installments, first_due_date, notes, created_at").eq("org_id", s.org.id).order("created_at", { ascending: false }),
    supabase.from("v_financial_entries").select("renegotiation_id, amount, open_amount, status, display_status, due_date").eq("org_id", s.org.id).not("renegotiation_id", "is", null).limit(5000),
  ]);
  const list = (rens ?? []).map((r) => {
    const ch = (children ?? []).filter((c) => c.renegotiation_id === r.id);
    return { ...r, paid: ch.filter((c) => c.status === "pago").length, open: ch.reduce((a, c) => a + Number(c.open_amount), 0),
      late: ch.filter((c) => c.display_status === "vencida").length, next: ch.filter((c) => ["pendente", "parcial"].includes(c.status)).map((c) => c.due_date).sort()[0] ?? null };
  });
  const cost = list.reduce((a, r) => a + Math.max(Number(r.new_total) - Number(r.original_open), 0), 0);

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-[13px] text-muted">Para renegociar, selecione as contas em aberto em Contas a pagar e use “Renegociar”.</p>
        <Button asChild size="sm" variant="outline"><Link href="/financeiro/contas-a-pagar?status=vencida">Ver contas vencidas</Link></Button>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Acordos" value={String(list.length)} />
        <Kpi label="Saldo em aberto dos acordos" value={formatBRL(list.reduce((a, r) => a + r.open, 0))} />
        <Kpi label="Custo total das renegociações" value={formatBRL(cost)} hint="novo total − saldo original" tone={cost > 0 ? "danger" : undefined} />
        <Kpi label="Parcelas de acordos em atraso" value={String(list.reduce((a, r) => a + r.late, 0))} tone={list.some((r) => r.late > 0) ? "danger" : undefined} />
      </div>
      <div className="mt-6">
        {list.length === 0 ? <EmptyState title="Nenhuma renegociação registrada" /> : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-surface-2/60 text-left text-[12px] text-muted"><tr><th className="px-3 py-2.5 font-medium">Data</th><th className="px-3 py-2.5 font-medium">Credor</th><th className="px-3 py-2.5 text-right font-medium">Saldo original</th><th className="px-3 py-2.5 text-right font-medium">Novo total</th><th className="px-3 py-2.5 text-right font-medium">Custo</th><th className="px-3 py-2.5 font-medium">Parcelas pagas</th><th className="px-3 py-2.5 text-right font-medium">Em aberto</th><th className="px-3 py-2.5 font-medium">Próximo vencimento</th><th className="px-3 py-2.5 font-medium">Situação</th></tr></thead>
              <tbody className="divide-y divide-border bg-surface">
                {list.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2.5 tabular">{formatDate(r.created_at)}</td>
                    <td className="px-3 py-2.5"><p className="font-medium">{r.creditor}</p>{r.notes && <p className="max-w-56 truncate text-[11px] text-subtle">{r.notes}</p>}</td>
                    <td className="px-3 py-2.5 text-right tabular">{formatBRL(r.original_open)}</td>
                    <td className="px-3 py-2.5 text-right tabular">{formatBRL(r.new_total)}</td>
                    <td className="px-3 py-2.5 text-right tabular text-danger">{formatBRL(Math.max(Number(r.new_total) - Number(r.original_open), 0))}</td>
                    <td className="px-3 py-2.5">{r.paid} de {r.installments}</td>
                    <td className="px-3 py-2.5 text-right font-medium tabular">{formatBRL(r.open)}</td>
                    <td className="px-3 py-2.5">{formatDate(r.next)}</td>
                    <td className="px-3 py-2.5">{r.open < 0.005 ? <Badge variant="success">Quitado</Badge> : r.late > 0 ? <Badge variant="danger">Em atraso</Badge> : <Badge>Em dia</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
