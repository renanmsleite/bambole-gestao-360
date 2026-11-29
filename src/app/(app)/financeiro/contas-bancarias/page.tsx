import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { formatBRL, formatDate, toNumber } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Kpi, SectionTitle } from "@/modules/central/kpi";
import { TransferButton } from "@/modules/financeiro/ui/transfer-button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Contas bancárias" };
const TYPES: Record<string, string> = { caixa: "Caixa", banco: "Banco", carteira_digital: "Carteira digital", adquirente: "Adquirente" };

export default async function BankAccountsPage() {
  const s = await getSession();
  const supabase = await createClient();
  const [{ data: bal, error }, { data: transfers }, { data: noAccount }] = await Promise.all([
    supabase.rpc("account_balances", { p_org: s.org.id }),
    supabase.from("account_transfers").select("id, amount, transfer_date, notes, from:from_account_id(name), to:to_account_id(name)").eq("org_id", s.org.id).order("transfer_date", { ascending: false }).limit(15),
    supabase.from("financial_payments").select("total_paid, financial_entries!inner(kind)").eq("org_id", s.org.id).is("account_id", null).limit(20000),
  ]);
  if (error) return <EmptyState title="Não foi possível carregar as contas" />;
  const rows = (bal ?? []) as { id: string; name: string; type: string; active: boolean; opening_balance: number; entradas: number; saidas: number; transf_in: number; transf_out: number; saldo: number; ultimo_movimento: string | null }[];
  const total = rows.filter((r) => r.active).reduce((a, r) => a + toNumber(r.saldo), 0);
  const unassigned = (noAccount ?? []).reduce((a, p) => {
    const e = (Array.isArray(p.financial_entries) ? p.financial_entries[0] : p.financial_entries) as { kind: string };
    return a + (e.kind === "receber" ? 1 : -1) * Number(p.total_paid);
  }, 0);
  const name = (x: unknown) => ((Array.isArray(x) ? x[0] : x) as { name: string } | null)?.name ?? "—";

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Kpi label="Saldo nas contas" value={formatBRL(total)} tone={total < 0 ? "danger" : undefined} />
        <Kpi label="Movimentos sem conta" value={formatBRL(unassigned)} hint="pagamentos sem conta informada" tone={Math.abs(unassigned) > 0.005 ? "warning" : undefined} />
        <Kpi label="Saldo total" value={formatBRL(total + unassigned)} hint="igual ao saldo disponível da Central" />
      </div>
      {Math.abs(unassigned) > 0.005 && <p className="mt-2 text-[12px] text-warning">Informe a conta nos pagamentos para o saldo de cada banco bater com o extrato. Vendas em dinheiro/PIX sem conta caem aqui.</p>}

      <SectionTitle aside={<div className="flex gap-2">{can(s.permissions, "financeiro", "create") && <TransferButton accounts={rows.filter((r) => r.active).map((r) => ({ id: r.id, name: r.name }))} />}
        <Link href="/configuracoes/contas" className="text-[13px] underline">Cadastrar ou editar contas</Link></div>}>Contas</SectionTitle>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-surface-2/60 text-left text-[12px] text-muted"><tr>
            <th className="px-3 py-2.5 font-medium">Conta</th><th className="px-3 py-2.5 text-right font-medium">Saldo inicial</th>
            <th className="px-3 py-2.5 text-right font-medium">Entradas</th><th className="px-3 py-2.5 text-right font-medium">Saídas</th>
            <th className="px-3 py-2.5 text-right font-medium">Transferências</th><th className="px-3 py-2.5 text-right font-medium">Saldo atual</th>
            <th className="px-3 py-2.5 font-medium">Último movimento</th></tr></thead>
          <tbody className="divide-y divide-border bg-surface">
            {rows.map((r) => (
              <tr key={r.id} className={r.active ? "" : "opacity-60"}>
                <td className="px-3 py-2.5"><p className="font-medium">{r.name}</p><p className="text-[11px] text-subtle">{TYPES[r.type]}{!r.active && " · inativa"}</p></td>
                <td className="px-3 py-2.5 text-right tabular">{formatBRL(r.opening_balance)}</td>
                <td className="px-3 py-2.5 text-right tabular text-success">{formatBRL(r.entradas)}</td>
                <td className="px-3 py-2.5 text-right tabular">{formatBRL(r.saidas)}</td>
                <td className="px-3 py-2.5 text-right tabular text-muted">{formatBRL(toNumber(r.transf_in) - toNumber(r.transf_out))}</td>
                <td className={cn("px-3 py-2.5 text-right font-semibold tabular", toNumber(r.saldo) < 0 && "text-danger")}>{formatBRL(r.saldo)}</td>
                <td className="px-3 py-2.5 text-muted">{formatDate(r.ultimo_movimento)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Card className="mt-6">
        <CardHeader><div><CardTitle>Transferências recentes</CardTitle><CardDescription>Movimentação entre contas próprias</CardDescription></div></CardHeader>
        <CardContent className="pt-2">
          {(transfers ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhuma transferência.</p> : (
            <ul className="divide-y divide-border">{(transfers ?? []).map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="tabular text-muted">{formatDate(t.transfer_date)}</span>
                <span className="flex-1">{name(t.from)} → {name(t.to)}{t.notes && <span className="text-[12px] text-subtle"> · {t.notes}</span>}</span>
                <Badge variant="outline">Transferência</Badge><span className="tabular font-medium">{formatBRL(t.amount)}</span>
              </li>))}</ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
