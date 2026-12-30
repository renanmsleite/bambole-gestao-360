import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { EmptyState } from "@/components/ui/empty-state";
import { SettingsNav } from "@/modules/configuracoes/ui/settings-nav";
import { MARKETING_NAV } from "@/modules/marketing/ui/nav";

export default async function MarketingLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  if (!can(s.permissions, "marketing")) return <EmptyState title="Sem acesso ao Marketing Studio" description="Peça a um proprietário para liberar o acesso em Configurações › Permissões." />;
  return (
    <div>
      <div className="mb-4">
        <h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">Bambolê Marketing Studio</h1>
        <p className="mt-1 text-sm text-muted">A agência interna da Bambolê: planejamento, campanhas, criação, influenciadoras, Grupo VIP e mídia paga, ligados a vendas, estoque e caixa. Nada é publicado sem aprovação.</p>
      </div>
      <SettingsNav tabs={MARKETING_NAV.map(([href, label]) => ({ href, label }))} root="/marketing" />
      <div className="mt-6">{children}</div>
    </div>
  );
}
