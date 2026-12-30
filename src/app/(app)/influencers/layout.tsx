import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { EmptyState } from "@/components/ui/empty-state";
import { SettingsNav } from "@/modules/configuracoes/ui/settings-nav";

const TABS = [
  { href: "/influencers", label: "Controle e permutas" },
  { href: "/influencers/cadastro", label: "Cadastro e parcerias" },
];

/** Área própria das influencers (fora do Marketing Studio); usa as permissões do Marketing. */
export default async function InfluencersLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  if (!can(s.permissions, "marketing")) return <EmptyState title="Sem acesso às influencers" description="Peça a um proprietário para liberar o Marketing em Configurações › Permissões." />;
  return (
    <div>
      <div className="mb-4">
        <h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">Influencers</h1>
        <p className="mt-1 text-sm text-muted">Pacotes mensais, divulgações, retiradas de permuta e saldo de cada influencer.</p>
      </div>
      <SettingsNav tabs={TABS} root="/influencers" />
      <div className="mt-6">{children}</div>
    </div>
  );
}
