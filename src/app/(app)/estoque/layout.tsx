import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { EmptyState } from "@/components/ui/empty-state";
import { SettingsNav } from "@/modules/configuracoes/ui/settings-nav";
import { STOCK_NAV } from "@/modules/estoque/nav";

export default async function StockLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  if (!can(s.permissions, "estoque")) return <EmptyState title="Sem acesso ao Estoque" description="Peça a um proprietário para liberar o acesso em Configurações › Permissões." />;
  return (
    <div>
      <div className="mb-4">
        <h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">Estoque Inteligente</h1>
        <p className="mt-1 text-sm text-muted">Peças, capital imobilizado, giro e reposição por marca e por grade. Toda movimentação tem origem, responsável e saldo registrados.</p>
      </div>
      <SettingsNav tabs={STOCK_NAV.map(([href, label]) => ({ href, label }))} root="/estoque" />
      <div className="mt-6">{children}</div>
    </div>
  );
}
