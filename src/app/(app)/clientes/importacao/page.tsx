import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CustomerImport } from "@/modules/crm/ui/customer-import";

export const metadata: Metadata = { title: "Importar clientes" };

export default async function CrmImportPage() {
  const s = await getSession();
  if (!can(s.permissions, "crm.importacao", "create")) return <EmptyState title="Sem permissão para importar clientes" description="Peça acesso a um proprietário." />;
  const supabase = await createClient();
  const { data: batches } = await supabase.from("import_batches").select("id, file_name, created_at, total_rows, created_count, skipped_count, error_count, options").eq("org_id", s.org.id).eq("module", "crm").order("created_at", { ascending: false }).limit(10);
  return (
    <div className="grid gap-3">
      <CustomerImport />
      <p className="text-[13px] text-muted">Histórico de vendas: importe em <Link href="/comercial/importacao" className="underline">Comercial › Importação</Link>. Cada venda é ligada ao cliente pelo telefone (ou cria o cliente), e o histórico alimenta métricas, segmentos e RFM sem gerar tarefas de pós-venda para compras antigas.</p>
      {(batches ?? []).length > 0 && <Card><CardHeader><CardTitle>Importações anteriores</CardTitle></CardHeader>
        <CardContent className="pt-2"><ul className="divide-y divide-border">{batches!.map((b) => <li key={b.id} className="flex items-center justify-between py-1.5 text-[13px]"><span>{b.file_name} · {formatDateTime(b.created_at)}</span>
          <span className="text-muted">{b.total_rows} linhas · {b.created_count} novos · {b.skipped_count} existentes · {b.error_count} erros</span></li>)}</ul></CardContent></Card>}
    </div>
  );
}
