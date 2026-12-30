import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { EmptyState } from "@/components/ui/empty-state";
import { SettingsNav } from "@/modules/configuracoes/ui/settings-nav";
import { CRM_NAV } from "@/modules/crm/nav";

export default async function CrmLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  if (!can(s.permissions, "crm")) return <EmptyState title="Sem acesso ao CRM" description="Peça a um proprietário para liberar o acesso em Configurações › Permissões." />;
  return (
    <div>
      <div className="mb-4">
        <h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">Clientes e CRM</h1>
        <p className="mt-1 text-sm text-muted">Relacionamento, recompra e fidelização das famílias que compram na Bambolê. A plataforma prepara o contato; quem envia é sempre uma pessoa, respeitando o consentimento de cada cliente.</p>
      </div>
      <SettingsNav tabs={CRM_NAV.map(([href, label]) => ({ href, label }))} root="/clientes" />
      <div className="mt-6">{children}</div>
    </div>
  );
}
