import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { EmptyState } from "@/components/ui/empty-state";
import { SettingsNav } from "@/modules/configuracoes/ui/settings-nav";
import { WA_NAV } from "@/modules/whatsapp/nav";
import { waConfig } from "@/lib/whatsapp/cloud";

export default async function WaLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  if (!can(s.permissions, "whatsapp")) return <EmptyState title="Sem acesso ao WhatsApp" description="Peça a um proprietário para liberar o acesso em Configurações › Permissões." />;
  const c = waConfig();
  const api = c.ready && c.orgId === s.org.id;
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">Central de WhatsApp</h1>
          <p className="mt-1 text-sm text-muted">Atendimento, funil de vendas, pós-venda e reativação. Nenhuma mensagem sai sem uma pessoa e sem respeitar consentimento, templates aprovados e a janela de 24 horas.</p></div>
        <span className={`rounded-full border px-3 py-1 text-[12px] ${api ? "border-success/40 bg-success/10 text-success" : "border-warning/40 bg-warning/10"}`}>{api ? "API oficial ativa" : "Modo manual (API oficial não configurada)"}</span>
      </div>
      <SettingsNav tabs={WA_NAV.map(([href, label]) => ({ href, label }))} root="/whatsapp" />
      <div className="mt-6">{children}</div>
    </div>
  );
}
