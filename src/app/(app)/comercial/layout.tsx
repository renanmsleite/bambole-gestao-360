import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { EmptyState } from "@/components/ui/empty-state";
import { SettingsNav } from "@/modules/configuracoes/ui/settings-nav";
import { COMERCIAL_NAV } from "@/modules/comercial/ui/nav";

export default async function CommercialLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  if (!can(s.permissions, "comercial")) return <EmptyState title="Sem acesso ao Comercial" description="Peça a um proprietário para liberar o acesso em Configurações › Permissões." />;
  return (
    <div>
      <div className="mb-4">
        <h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">Comercial</h1>
        <p className="mt-1 text-sm text-muted">Vendas, canais, metas e inteligência comercial com dados reais. Indicadores sem base aparecem como indisponíveis.</p>
      </div>
      <SettingsNav tabs={COMERCIAL_NAV.map(([href, label]) => ({ href, label }))} root="/comercial" />
      <div className="mt-6">{children}</div>
    </div>
  );
}
