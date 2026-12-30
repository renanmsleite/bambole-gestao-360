import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { EmptyState } from "@/components/ui/empty-state";
import { SettingsNav } from "@/modules/configuracoes/ui/settings-nav";
import { LIB_NAV } from "@/modules/biblioteca/nav";

export default async function LibraryLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  if (!can(s.permissions, "biblioteca")) return <EmptyState title="Sem acesso à Biblioteca" description="Peça a um proprietário para liberar o acesso em Configurações › Permissões." />;
  return (
    <div>
      <div className="mb-4"><h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">Biblioteca Bambolê</h1>
        <p className="mt-1 text-sm text-muted">Logos, identidade visual, fotos, artes, vídeos, roteiros, copys, catálogos, contratos, notas fiscais, embalagens, etiquetas, manuais e treinamentos — com versões, permissões e histórico.</p></div>
      <SettingsNav tabs={LIB_NAV.map(([href, label]) => ({ href, label }))} root="/biblioteca" />
      <div className="mt-6">{children}</div>
    </div>
  );
}
