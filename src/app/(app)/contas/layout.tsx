import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { EmptyState } from "@/components/ui/empty-state";
import { SettingsNav } from "@/modules/configuracoes/ui/settings-nav";

const TABS = [{ href: "/contas", label: "Mês" }, { href: "/contas/ano", label: "Ano" }, { href: "/contas/lancamentos", label: "Todos os lançamentos" }];

export default async function AccountsLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  if (!can(s.permissions, "financeiro")) return <EmptyState title="Sem acesso ao financeiro" description="Peça a um proprietário para liberar o acesso em Configurações › Permissões." />;
  return (
    <div>
      <div className="mb-4"><h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">Contas da loja</h1>
        <p className="mt-1 text-sm text-muted">Tudo o que a loja paga, separado por grupo.</p></div>
      <SettingsNav tabs={TABS} root="/contas" />
      <div className="mt-5">{children}</div>
    </div>
  );
}
