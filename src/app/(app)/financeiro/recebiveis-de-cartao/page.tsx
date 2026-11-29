import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { formatBRL, formatDate, todayISO } from "@/lib/format";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Kpi, SectionTitle } from "@/modules/central/kpi";
import { AcquirersManager, type Acquirer } from "@/modules/financeiro/ui/acquirers-manager";
import { EntriesPage } from "@/modules/financeiro/entries-page";

export const metadata: Metadata = { title: "Recebíveis de cartão" };

export default async function CardReceivablesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await getSession();
  const sp = await searchParams;
  const supabase = await createClient();
  const today = todayISO();
  const [acq, rules, accounts, open, divs] = await Promise.all([
    supabase.from("card_acquirers").select("id, name, account_id, debit_days, credit_days, anticipation_month_pct").eq("org_id", s.org.id).order("name"),
    supabase.from("card_fee_rules").select("id, acquirer_id, card_brand, payment_type, installments_from, installments_to, fee_pct").eq("org_id", s.org.id).order("payment_type").order("installments_from"),
    supabase.from("financial_accounts").select("id, name").eq("org_id", s.org.id).eq("active", true).order("name"),
    supabase.from("v_financial_entries").select("gross_amount, fee_amount, open_amount, due_date, is_overdue").eq("org_id", s.org.id).eq("kind", "receber")
      .in("payment_method", ["cartao_credito", "cartao_debito"]).in("status", ["pendente", "parcial"]).limit(10000),
    supabase.from("financial_payments").select("discount, paid_at, financial_entries!inner(description, kind, payment_method)").eq("org_id", s.org.id).eq("is_divergence", true)
      .order("paid_at", { ascending: false }).limit(20),
  ]);
  const o = open.data ?? [];
  const sum = (k: string, f: (r: Record<string, unknown>) => boolean = () => true) => o.filter(f).reduce((a, r: Record<string, unknown>) => a + Number(r[k] ?? 0), 0);
  const list: Acquirer[] = (acq.data ?? []).map((a) => ({ ...a, anticipation_month_pct: Number(a.anticipation_month_pct),
    rules: (rules.data ?? []).filter((r) => r.acquirer_id === a.id).map((r) => ({ ...r, fee_pct: Number(r.fee_pct) })) }));

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="Valor bruto a receber" value={formatBRL(sum("gross_amount"))} />
        <Kpi label="Taxas" value={formatBRL(sum("fee_amount"))} hint="descontadas pela operadora" />
        <Kpi label="Valor líquido a receber" value={formatBRL(sum("open_amount"))} />
        <Kpi label="Próximos 30 dias" value={formatBRL(sum("open_amount", (r) => String(r.due_date) <= new Date(Date.parse(today) + 30 * 864e5).toISOString().slice(0, 10)))} />
        <Kpi label="Previsto e não recebido" value={formatBRL(sum("open_amount", (r) => Boolean(r.is_overdue)))} tone={sum("open_amount", (r) => Boolean(r.is_overdue)) > 0 ? "danger" : undefined} hint="data prevista já passou" />
      </div>
      <SectionTitle>Recebíveis</SectionTitle>
      <p className="mb-3 text-[13px] text-muted">Para conferir, use “Receber” informando o valor que caiu na conta. Se veio a menor, marque a divergência: o título fecha e a diferença fica registrada para contestação.</p>
      <CardList searchParams={sp} />
      <div className="mt-6 grid gap-3 lg:grid-cols-[1fr_380px]">
        <AcquirersManager acquirers={list} accounts={accounts.data ?? []} canEdit={can(s.permissions, "financeiro", "edit")} />
        <Card className="h-fit">
          <CardHeader><div><CardTitle>Divergências recentes</CardTitle><CardDescription>Recebimentos abaixo do previsto</CardDescription></div></CardHeader>
          <CardContent className="pt-2">
            {(divs.data ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhuma divergência registrada.</p> : (
              <ul className="divide-y divide-border">
                {(divs.data ?? []).map((d, i) => {
                  const e = (Array.isArray(d.financial_entries) ? d.financial_entries[0] : d.financial_entries) as { description: string } | null;
                  return <li key={i} className="flex justify-between gap-2 py-2 text-[13px]"><span className="truncate">{formatDate(d.paid_at)} · {e?.description}</span><span className="tabular text-danger">−{formatBRL(d.discount)}</span></li>;
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

async function CardList({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  return <EntriesPage kind="receber" cardOnly searchParams={searchParams} />;
}
