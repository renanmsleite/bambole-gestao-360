import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { EmptyState } from "@/components/ui/empty-state";
import { SettingsNav } from "@/modules/configuracoes/ui/settings-nav";
import { ECOM_NAV } from "@/modules/ecommerce/nav";

export default async function EcommerceLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  if (!can(s.permissions, "ecommerce")) return <EmptyState title="Sem acesso ao E-commerce" description="Peça a um proprietário para liberar o acesso em Configurações › Permissões." />;
  return (
    <div>
      <div className="mb-4"><h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">E-commerce</h1>
        <p className="mt-1 text-sm text-muted">Loja virtual voudebambole.com.br (plataforma Tray): conteúdo dos anúncios, fotos, pedidos, envios, cupons, carrinhos e indicadores.</p></div>
      <SettingsNav tabs={ECOM_NAV.map(([href, label]) => ({ href, label }))} root="/ecommerce" />
      <div className="mt-6">{children}</div>
    </div>
  );
}
