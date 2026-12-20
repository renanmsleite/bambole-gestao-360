import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { SettingsNav } from "@/modules/configuracoes/ui/settings-nav";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  const p = s.permissions;
  if (!can(p, "configuracoes") && !can(p, "configuracoes.metas") && !can(p, "configuracoes.usuarios") && !can(p, "configuracoes.auditoria") && !can(p, "integracoes")) {
    return <EmptyState title="Sem acesso às configurações" />;
  }
  const tabs = [
    { href: "/configuracoes", label: "Empresa", show: can(p, "configuracoes") },
    { href: "/configuracoes/unidades", label: "Unidades", show: can(p, "configuracoes") },
    { href: "/configuracoes/canais-e-marcas", label: "Canais e marcas", show: can(p, "configuracoes") },
    { href: "/configuracoes/contas", label: "Contas e saldos", show: can(p, "financeiro") },
    { href: "/configuracoes/usuarios", label: "Usuários", show: can(p, "configuracoes.usuarios") },
    { href: "/configuracoes/permissoes", label: "Permissões", show: can(p, "configuracoes.usuarios") },
    { href: "/configuracoes/integracoes", label: "Integrações", show: can(p, "integracoes") },
    { href: "/configuracoes/ias", label: "IAs e API", show: can(p, "integracoes") },
    { href: "/configuracoes/auditoria", label: "Auditoria", show: can(p, "configuracoes.auditoria") },
    { href: "/configuracoes/arquivo", label: "Arquivo", show: true },
    { href: "/configuracoes/sobre", label: "Sobre e roadmap", show: true },
  ].filter((t) => t.show).map(({ href, label }) => ({ href, label }));
  return (
    <div>
      <PageHeader title="Configurações" description="Parâmetros da empresa, acessos e governança." />
      <SettingsNav tabs={tabs} />
      <div className="mt-6">{children}</div>
    </div>
  );
}
