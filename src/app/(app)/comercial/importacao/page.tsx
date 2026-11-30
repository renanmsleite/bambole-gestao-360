import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionTitle } from "@/modules/central/kpi";
import { SalesImport } from "@/modules/comercial/ui/sales-import";

export const metadata: Metadata = { title: "Importação de vendas" };

export default async function SalesImportPage() {
  const s = await getSession();
  if (!can(s.permissions, "comercial.importacao", "create")) return <EmptyState title="Sem permissão para importar vendas" description="A importação exige a permissão Comercial › Importação de vendas." />;
  const supabase = await createClient();
  const { data: batches } = await supabase.from("import_batches").select("id, created_at, source, provider, file_name, total_rows, created_count, skipped_count, error_count, options")
    .eq("org_id", s.org.id).eq("module", "comercial").order("created_at", { ascending: false }).limit(20);
  return (
    <div>
      <SalesImport units={s.units} currentUnitId={s.unitId ?? s.units[0]?.id ?? null} />
      <SectionTitle>Importações anteriores</SectionTitle>
      {(batches ?? []).length === 0 ? <p className="text-[13px] text-muted">Nenhuma importação ainda.</p> : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-surface-2/60 text-left text-[12px] text-muted"><tr><th className="px-3 py-2 font-medium">Quando</th><th className="px-3 py-2 font-medium">Arquivo</th><th className="px-3 py-2 text-right font-medium">Vendas</th><th className="px-3 py-2 text-right font-medium">Criadas</th><th className="px-3 py-2 text-right font-medium">Já existiam</th><th className="px-3 py-2 text-right font-medium">Erros</th><th className="px-3 py-2 font-medium">Integração</th></tr></thead>
            <tbody className="divide-y divide-border bg-surface">
              {(batches ?? []).map((b) => { const o = (b.options ?? {}) as { generate_finance?: boolean; apply_stock?: boolean }; return (
                <tr key={b.id}><td className="px-3 py-2 tabular">{formatDateTime(b.created_at)}</td><td className="px-3 py-2">{b.source === "api" ? `API ${b.provider ?? ""}` : b.file_name ?? "planilha"}</td>
                  <td className="px-3 py-2 text-right tabular">{b.total_rows}</td><td className="px-3 py-2 text-right tabular">{b.created_count}</td><td className="px-3 py-2 text-right tabular">{b.skipped_count}</td>
                  <td className="px-3 py-2 text-right tabular">{b.error_count}</td>
                  <td className="px-3 py-2"><div className="flex gap-1">{o.generate_finance ? <Badge variant="info">Financeiro</Badge> : <Badge variant="outline">Só análise</Badge>}{o.apply_stock && <Badge variant="info">Estoque</Badge>}</div></td></tr>); })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-[12px] text-subtle">Integração por API: a plataforma já usa o mesmo processo de importação com proteção contra duplicidade por número de documento. Quando o ERP for definido, um conector chamará esse processo automaticamente; as credenciais ficarão só no servidor.</p>
    </div>
  );
}
