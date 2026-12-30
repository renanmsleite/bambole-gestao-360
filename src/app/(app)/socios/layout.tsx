import { EmptyState } from "@/components/ui/empty-state";
import { SettingsNav } from "@/modules/configuracoes/ui/settings-nav";
import { partnerContext } from "@/modules/socios/access";
import { SOCIOS_NAV } from "@/modules/socios/queries";

export const dynamic = "force-dynamic";

export default async function SociosLayout({ children }: { children: React.ReactNode }) {
  const { ok } = await partnerContext();
  if (!ok) return <EmptyState title="Área restrita" description="O Espaço dos Sócios é exclusivo dos proprietários autorizados. A autorização é dada por um sócio já autorizado, dentro do próprio módulo." />;
  return (
    <div>
      <div className="mb-4"><h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">Espaço dos Sócios</h1>
        <p className="mt-1 text-sm text-muted">Administração estratégica, patrimonial e financeira. Visível só para os proprietários autorizados; cada leitura e alteração é protegida no banco de dados e registrada na auditoria do módulo.</p></div>
      <SettingsNav tabs={SOCIOS_NAV.map(([href, label]) => ({ href, label }))} root="/socios" />
      <div className="mt-6">{children}</div>
    </div>
  );
}
