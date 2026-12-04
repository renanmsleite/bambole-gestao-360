import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { formatBRL, formatDate } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ImportDialog } from "@/modules/financeiro/ui/import-dialog";

export const metadata: Metadata = { title: "Importar histórico financeiro" };

/** Histórico desde a abertura da loja: o que já foi pago (saídas) e recebido (entradas), mês a mês. */
export default async function ImportHistoryPage() {
  const s = await getSession();
  if (!can(s.permissions, "financeiro.importacao", "create")) return <EmptyState title="Sem permissão para importar" description="Peça ao proprietário a permissão Financeiro › Importação de planilhas." />;
  const supabase = await createClient();
  const [accounts, cats, imported] = await Promise.all([
    supabase.from("financial_accounts").select("id, name").eq("org_id", s.org.id).eq("active", true).order("name"),
    supabase.from("financial_categories").select("name, kind").eq("org_id", s.org.id).eq("active", true).order("name"),
    supabase.from("financial_entries").select("kind, amount, paid_at").eq("org_id", s.org.id).not("import_hash", "is", null).limit(20000),
  ]);
  const accs = accounts.data ?? [];
  if (accs.length === 0) return <EmptyState title="Cadastre antes as contas da loja" description="Em Financeiro › Contas bancárias (banco, caixa da loja, carteira digital). O histórico precisa saber em qual conta cada valor entrou ou saiu." />;
  const catNames = (k: string) => (cats.data ?? []).filter((c) => c.kind === k).map((c) => c.name);
  const imp = imported.data ?? [];
  const sum = (k: string) => imp.filter((e) => e.kind === k).reduce((a, e) => a + Number(e.amount), 0);
  const dates = imp.map((e) => e.paid_at).filter(Boolean).sort() as string[];
  return (
    <div className="grid gap-4">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Importar histórico financeiro</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          Traga tudo o que a loja já pagou e recebeu desde a abertura. Cada linha com data de pagamento entra como <strong>já liquidada</strong>:
          aparece no fluxo de caixa, na DRE e no saldo das contas, sem virar conta em atraso. Nada é gravado antes da prévia, e reimportar o mesmo arquivo não duplica.
        </p>
        {imp.length > 0 && <p className="mt-2 text-[13px] text-muted">Já importado: {imp.length} lançamento(s) · saídas {formatBRL(sum("pagar"))} · entradas {formatBRL(sum("receber"))}{dates.length ? ` · de ${formatDate(dates[0]!)} a ${formatDate(dates[dates.length - 1]!)}` : ""}.</p>}
      </div>

      <Card><CardHeader><div><CardTitle>Antes de importar</CardTitle></div></CardHeader>
        <CardContent className="grid gap-2 pt-2 text-[13px] text-muted">
          <p><strong className="text-foreground">1. Saldo inicial:</strong> em Contas bancárias, coloque o saldo de cada conta no dia em que o histórico começa. Sem isso, o saldo de hoje não vai bater com o extrato.</p>
          <p><strong className="text-foreground">2. Uma linha por pagamento ou recebimento</strong> (ou por mês, se você só tem o total mensal). Datas DD/MM/AAAA, valores 1.234,56. Até 2.000 linhas por arquivo: divida por ano se passar disso.</p>
          <p><strong className="text-foreground">3. Categorias com o nome exato</strong> das cadastradas, para a DRE sair certa. Linhas sem categoria entram, mas ficam como &quot;sem categoria&quot; até você ajustar.</p>
          <p><strong className="text-foreground">4. Não importe aqui as vendas que já estão no Comercial</strong> (ou que vão ser importadas de outro sistema): elas já geram as entradas e contariam em dobro.</p>
          <details className="mt-1"><summary className="cursor-pointer text-foreground">Ver nomes das categorias</summary>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <p><strong className="text-foreground">Saídas:</strong> {catNames("pagar").join(" · ") || "—"}</p>
              <p><strong className="text-foreground">Entradas:</strong> {catNames("receber").join(" · ") || "—"}</p>
            </div>
          </details>
        </CardContent></Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card><CardHeader><div><CardTitle>Saídas: o que já foi pago</CardTitle><CardDescription>Fornecedores, aluguel, salários, impostos, contas de consumo, parcelas.</CardDescription></div></CardHeader>
          <CardContent className="p-0"><ImportDialog mode="pagar" accounts={accs} /></CardContent></Card>
        <Card><CardHeader><div><CardTitle>Entradas: o que já foi recebido</CardTitle><CardDescription>Vendas (por dia ou total do mês), aportes, recebimentos de crediário e outras receitas.</CardDescription></div></CardHeader>
          <CardContent className="p-0"><ImportDialog mode="receber" accounts={accs} /></CardContent></Card>
      </div>
    </div>
  );
}
