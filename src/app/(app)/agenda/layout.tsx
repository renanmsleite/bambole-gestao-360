import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { EmptyState } from "@/components/ui/empty-state";
import { SettingsNav } from "@/modules/configuracoes/ui/settings-nav";
import { AGENDA_NAV } from "@/modules/agenda/nav";
import { QuickCapture } from "@/modules/agenda/ui/quick-capture";

export default async function AgendaLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  if (!can(s.permissions, "agenda")) return <EmptyState title="Sem acesso à Agenda e Tarefas" description="Peça a um proprietário para liberar o acesso em Configurações › Permissões." />;
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">Agenda e Tarefas</h1>
          <p className="mt-1 text-sm text-muted">Rotina, compromissos, tarefas, projetos e anotações da empresa num só lugar, com a agenda integrada ao financeiro, compras, marketing e comercial.</p></div>
        <QuickCapture />
      </div>
      <SettingsNav tabs={AGENDA_NAV.map(([href, label]) => ({ href, label }))} root="/agenda" />
      <div className="mt-6">{children}</div>
    </div>
  );
}
