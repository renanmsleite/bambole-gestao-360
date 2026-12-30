import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { EmptyState } from "@/components/ui/empty-state";
import { SettingsNav } from "@/modules/configuracoes/ui/settings-nav";

export default async function SalesLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  if (!can(s.permissions, "financeiro")) return <EmptyState title="Sem acesso ao financeiro" description="Peça a um proprietário para liberar o acesso em Configurações › Permissões." />;
  return (
    <div>
      <div className="mb-4"><h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">Vendas</h1>
        <p className="mt-1 text-sm text-muted">O fechamento de cada dia e a evolução mês a mês.</p></div>
      <SettingsNav tabs={[{ href: "/vendas", label: "Dia a dia" }, { href: "/vendas/meses", label: "Mês a mês" }]} root="/vendas" />
      <div className="mt-5">{children}</div>
    </div>
  );
}
