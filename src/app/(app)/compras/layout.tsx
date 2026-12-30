import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { EmptyState } from "@/components/ui/empty-state";
import { SettingsNav } from "@/modules/configuracoes/ui/settings-nav";

const NAV = [
  ["/compras", "Dashboard"], ["/compras/fornecedores", "Fornecedores"], ["/compras/representantes", "Representantes"], ["/compras/marcas", "Marcas"],
  ["/compras/pedidos", "Pedidos de compra"], ["/compras/colecoes", "Coleções e calendário"], ["/compras/entregas", "Entregas"],
  ["/compras/negociacoes", "Negociações"], ["/compras/obrigacoes", "Obrigações financeiras"], ["/compras/orcamento", "Orçamento e Open to Buy"],
  ["/compras/relatorios", "Relatórios"],
] as const;

export default async function PurchasingLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  if (!can(s.permissions, "compras")) return <EmptyState title="Sem acesso a Compras e Fornecedores" description="Peça a um proprietário para liberar o acesso em Configurações › Permissões." />;
  return (
    <div>
      <div className="mb-4">
        <h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">Compras e Fornecedores</h1>
        <p className="mt-1 text-sm text-muted">Fornecedores, pedidos, coleções e orçamento, integrados ao financeiro. Nenhum pedido é aprovado e nenhum pagamento é feito automaticamente.</p>
      </div>
      <SettingsNav tabs={NAV.map(([href, label]) => ({ href, label }))} root="/compras" />
      <div className="mt-6">{children}</div>
    </div>
  );
}
