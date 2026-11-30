import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadStockOptions } from "@/modules/estoque/queries";
import { ProductImport } from "@/modules/estoque/ui/product-import";

export const metadata: Metadata = { title: "Importar produtos" };

export default async function StockImportPage() {
  const s = await getSession();
  if (!can(s.permissions, "estoque.importacao", "create")) return <EmptyState title="Sem permissão para importar produtos" description="Peça acesso a um proprietário." />;
  const supabase = await createClient();
  const [opts, batches] = await Promise.all([loadStockOptions(s.org.id),
    supabase.from("import_batches").select("id, file_name, provider, created_at, total_rows, created_count, skipped_count, error_count").eq("org_id", s.org.id).eq("module", "estoque").order("created_at", { ascending: false }).limit(10)]);
  return (
    <div className="grid gap-3">
      <ProductImport units={opts.units} />
      <Card><CardHeader><CardTitle>Integração com ERP e e-commerce</CardTitle></CardHeader>
        <CardContent className="grid gap-2 pt-2 text-[13px] text-muted">
          <p>Hoje a sincronização é por planilha exportada do sistema. A estrutura para API já existe: cada produto guarda o código de cada sistema (ERP, e-commerce, Tray) e a importação reconhece o produto por esse código, depois pelo código de barras e depois pelo SKU, sem duplicar.</p>
          <p>Vendas do site entram em <Link href="/comercial/importacao" className="underline">Comercial › Importação</Link> (deduplicadas por documento) e baixam o estoque pelo mesmo núcleo de movimentação. Pedidos reservados no site podem ser registrados como reserva até o faturamento.</p>
          <p>A conexão automática depende das credenciais da API do ERP e da loja virtual, que ainda não foram fornecidas; nenhuma sincronização roda sem elas.</p>
        </CardContent></Card>
      {(batches.data ?? []).length > 0 && <Card><CardHeader><CardTitle>Importações anteriores</CardTitle></CardHeader>
        <CardContent className="pt-2"><ul className="divide-y divide-border">{batches.data!.map((b) => <li key={b.id} className="flex items-center justify-between py-1.5 text-[13px]"><span>{b.file_name} · {b.provider ?? "planilha"} · {formatDateTime(b.created_at)}</span>
          <span className="text-muted">{b.total_rows} linhas · {b.created_count} novos · {b.skipped_count} existentes · {b.error_count} erros</span></li>)}</ul></CardContent></Card>}
    </div>
  );
}
