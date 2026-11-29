import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { formatBRL } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";
import { Kpi, SectionTitle } from "@/modules/central/kpi";
import { ReconPanel, type ReconLine, type Suggestion } from "@/modules/financeiro/ui/recon-panel";

export const metadata: Metadata = { title: "Conciliação financeira" };

export default async function ReconciliationPage({ searchParams }: { searchParams: Promise<{ conta?: string }> }) {
  const s = await getSession();
  if (!can(s.permissions, "financeiro.conciliacao")) return <EmptyState title="Sem acesso à conciliação" />;
  const { conta } = await searchParams;
  const supabase = await createClient();
  const { data: accounts } = await supabase.from("financial_accounts").select("id, name").eq("org_id", s.org.id).eq("active", true).order("name");
  const accountId = accounts?.find((a) => a.id === conta)?.id ?? accounts?.[0]?.id ?? null;
  if (!accountId) return <EmptyState title="Cadastre uma conta bancária" description="Em Configurações › Contas e saldos." />;
  const [lines, sugg, stats, divs] = await Promise.all([
    supabase.from("bank_statement_lines").select("id, line_date, description, amount, status").eq("org_id", s.org.id).eq("account_id", accountId).eq("status", "pendente").order("line_date").limit(500),
    supabase.rpc("reconciliation_suggestions", { p_org: s.org.id, p_account: accountId }),
    supabase.from("bank_statement_lines").select("status").eq("org_id", s.org.id).eq("account_id", accountId).limit(20000),
    supabase.from("financial_payments").select("discount").eq("org_id", s.org.id).eq("is_divergence", true).limit(5000),
  ]);
  const st = stats.data ?? [];
  const divTotal = (divs.data ?? []).reduce((a, d) => a + Number(d.discount), 0);
  return (
    <div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Linhas pendentes" value={String(st.filter((x) => x.status === "pendente").length)} />
        <Kpi label="Conciliadas" value={String(st.filter((x) => x.status === "conciliado").length)} />
        <Kpi label="Ignoradas" value={String(st.filter((x) => x.status === "ignorado").length)} />
        <Kpi label="Divergências de cartão" value={formatBRL(divTotal)} href="/financeiro/recebiveis-de-cartao" tone={divTotal > 0 ? "danger" : undefined} />
      </div>
      <SectionTitle>Extrato x sistema</SectionTitle>
      <ReconPanel accounts={accounts ?? []} accountId={accountId}
        lines={(lines.data ?? []).map((l) => ({ ...l, amount: Number(l.amount) })) as ReconLine[]}
        suggestions={((sugg.data ?? []) as Suggestion[]).map((x) => ({ ...x, amount: Number(x.amount) }))}
        canEdit={can(s.permissions, "financeiro.conciliacao", "edit")} />
      <p className="mt-4 text-[12px] text-subtle">Recebíveis de cartão também são conciliados em <Link href="/financeiro/recebiveis-de-cartao" className="underline">Recebíveis de cartão</Link>, informando o valor que a operadora depositou.</p>
    </div>
  );
}
