import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { EmptyState } from "@/components/ui/empty-state";
import { SettingsNav } from "@/modules/configuracoes/ui/settings-nav";

export const dynamic = "force-dynamic";

export default async function IntelligenceLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  if (!can(s.permissions, "ia")) return <EmptyState title="Sem acesso à Inteligência Bambolê" description="Peça a um administrador para liberar a permissão Inteligência Bambolê." />;
  const tabs = [
    { href: "/inteligencia", label: "Assistente e especialistas", show: true },
    { href: "/inteligencia/conselho", label: "Conselho estratégico", show: can(s.permissions, "ia.conselho") },
    { href: "/inteligencia/alertas", label: "Alertas proativos", show: true },
    { href: "/inteligencia/relatorios", label: "Relatórios executivos", show: can(s.permissions, "ia.relatorios") },
    { href: "/inteligencia/memoria", label: "Memória empresarial", show: true },
    { href: "/inteligencia/configuracoes", label: "Configurações e custos", show: can(s.permissions, "ia.configuracoes") },
  ].filter((t) => t.show);
  return (
    <div>
      <div className="mb-4"><h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">Inteligência Bambolê</h1>
        <p className="mt-1 text-sm text-muted">Conselho estratégico virtual. Consulta só os dados que o seu perfil pode ver, cita fonte e data, separa fatos de estimativas e não executa pagamentos, compras, publicações ou mensagens.</p></div>
      <SettingsNav tabs={tabs} root="/inteligencia" />
      <div className="mt-6">{children}</div>
    </div>
  );
}
