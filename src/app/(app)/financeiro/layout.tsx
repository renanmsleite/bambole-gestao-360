import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { EmptyState } from "@/components/ui/empty-state";
import { SettingsNav } from "@/modules/configuracoes/ui/settings-nav";
import { FIN_NAV } from "@/modules/financeiro/nav";

export default async function FinanceLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  if (!can(s.permissions, "financeiro")) {
    return <EmptyState title="Sem acesso ao Financeiro" description="Peça a um proprietário para liberar o acesso em Configurações › Permissões." />;
  }
  const tabs = FIN_NAV.filter((t) => can(s.permissions, t.perm)).map(({ href, label }) => ({ href, label }));
  return (
    <div>
      <div className="mb-4">
        <h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">Financeiro</h1>
        <p className="mt-1 text-sm text-muted">Caixa, contas, cartões, dívidas e resultado com dados reais.</p>
      </div>
      <SettingsNav tabs={tabs} root="/financeiro" />
      <div className="mt-6">{children}</div>
    </div>
  );
}
