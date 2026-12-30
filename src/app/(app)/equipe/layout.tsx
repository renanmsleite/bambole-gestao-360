import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { EmptyState } from "@/components/ui/empty-state";
import { SettingsNav } from "@/modules/configuracoes/ui/settings-nav";
import { EQUIPE_NAV } from "@/modules/equipe/nav";

export default async function EquipeLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  if (!can(s.permissions, "equipe")) return <EmptyState title="Sem acesso à Equipe" description="Peça a um proprietário para liberar o acesso em Configurações › Permissões." />;
  return (
    <div>
      <div className="mb-4"><h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">Equipe</h1>
        <p className="mt-1 text-sm text-muted">Pessoas, escalas, jornada, desempenho, comissões, treinamentos e rotinas da loja. Dados pessoais e salários ficam visíveis só para quem tem permissão e para a própria pessoa.</p></div>
      <SettingsNav tabs={EQUIPE_NAV.map(([href, label]) => ({ href, label }))} root="/equipe" />
      <div className="mt-6">{children}</div>
    </div>
  );
}
