import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePartner } from "@/modules/socios/access";
import { loadOwners } from "@/modules/socios/queries";
import { AccessButton } from "@/modules/socios/ui/controls";

export const metadata: Metadata = { title: "Acesso e auditoria" };
const TABLE: Record<string, string> = { partner_access: "Acesso", partners: "Sócios", partner_movements: "Movimentações", business_assets: "Patrimônio", strategic_objectives: "Objetivos", strategic_goals: "Metas",
  kpis: "Indicadores", kpi_values: "Valores de indicadores", action_plans: "Planos de ação", swot_items: "SWOT", growth_stages: "Jornada", growth_projects: "Projetos", decision_log: "Decisões", expansion_simulations: "Simulações" };
const ACTION: Record<string, string> = { INSERT: "criou", UPDATE: "alterou", DELETE: "excluiu", AUTORIZAR: "autorizou", REVOGAR: "revogou" };

export default async function AccessPage() {
  const s = await requirePartner();
  const supabase = await createClient();
  const [owners, access, audit] = await Promise.all([
    loadOwners(s.org.id),
    supabase.from("partner_access").select("user_id, authorized_at, revoked_at").eq("org_id", s.org.id),
    supabase.from("partner_audit").select("id, table_name, action, actor_id, changed, new_data, old_data, at").eq("org_id", s.org.id).order("at", { ascending: false }).limit(100),
  ]);
  const acc = new Map((access.data ?? []).map((a) => [a.user_id, a]));
  const ownerName = new Map(owners.map((o) => [o.id, o.name]));
  const label = (row: Record<string, unknown> | null) => String(row?.title ?? row?.name ?? row?.text ?? "").slice(0, 60);
  return (
    <div className="grid gap-3">
      <Card><CardHeader><CardTitle>Proprietários e acesso</CardTitle></CardHeader>
        <CardContent className="pt-1 text-[13px]">
          <table className="w-full"><tbody>{owners.map((o) => { const a = acc.get(o.id); const active = a && !a.revoked_at; return (
            <tr key={o.id} className="border-t border-border first:border-0"><td className="py-2">{o.name}{o.id === s.user.id && <span className="ml-1 text-muted">(você)</span>}</td>
              <td>{active ? <Badge variant="success">Autorizado desde {formatDateTime(a.authorized_at)}</Badge> : a?.revoked_at ? <Badge>Revogado em {formatDateTime(a.revoked_at)}</Badge> : <Badge variant="outline">Sem acesso</Badge>}</td>
              <td className="text-right"><AccessButton userId={o.id} name={o.name} mode={active ? "revogar" : "autorizar"} /></td></tr>); })}</tbody></table>
          <p className="mt-2 text-[12px] text-muted">Só proprietários podem ser autorizados, e só por um sócio já autorizado. A matriz de permissões não abre este módulo: um administrador com permissão total continua sem acesso. Quem deixa de ser proprietário perde o acesso na hora. Para tornar alguém proprietário, use Configurações › Usuários. Recomendado: ativar a verificação em duas etapas nas contas dos sócios.</p>
        </CardContent></Card>
      <Card><CardHeader><CardTitle>Auditoria do módulo</CardTitle></CardHeader>
        <CardContent className="grid gap-1 pt-1 text-[13px]">
          {(audit.data ?? []).length === 0 ? <p className="text-muted">Sem registros.</p> : (audit.data ?? []).map((r) => {
            const row = (r.new_data ?? r.old_data) as Record<string, unknown> | null;
            const who = r.table_name === "partner_access" ? ownerName.get(String(row?.user_id)) : label(row);
            return <div key={r.id} className="flex flex-wrap justify-between gap-x-3 border-t border-border pt-1 first:border-0">
              <span><span className="font-medium">{ownerName.get(r.actor_id ?? "") ?? "Sistema"}</span> {ACTION[r.action] ?? r.action} · {TABLE[r.table_name] ?? r.table_name}{who ? `: ${who}` : ""}
                {r.changed?.length ? <span className="text-[11px] text-muted"> ({r.changed.join(", ")})</span> : null}</span>
              <span className="text-[12px] text-muted">{formatDateTime(r.at)}</span></div>; })}
        </CardContent></Card>
    </div>
  );
}
