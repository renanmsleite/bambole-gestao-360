import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, todayISO } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { loadEmployees, loadJobRoles } from "@/modules/equipe/queries";
import { PeopleFormButton, type PeopleField } from "@/modules/equipe/ui/form";
import { AnnouncementRead, DeleteButton } from "@/modules/equipe/ui/controls";

export const metadata: Metadata = { title: "Comunicados internos" };
type A = { id: string; title: string; body: string; audience: string; role_ids: string[]; unit_id: string | null; pinned: boolean; requires_ack: boolean; published_at: string | null; expires_on: string | null; created_by: string | null };

export default async function AnnouncementsPage() {
  const s = await getSession();
  const supabase = await createClient();
  const P = s.permissions, mgr = can(P, "equipe.gestao"), today = todayISO();
  const [anns, reads, roles, emps, allReads] = await Promise.all([
    supabase.from("announcements").select("id, title, body, audience, role_ids, unit_id, pinned, requires_ack, published_at, expires_on, created_by").eq("org_id", s.org.id).order("pinned", { ascending: false }).order("published_at", { ascending: false, nullsFirst: true }).limit(100),
    supabase.from("announcement_reads").select("announcement_id, acknowledged_at").eq("user_id", s.user.id),
    loadJobRoles(s.org.id), loadEmployees(s.org.id),
    mgr ? supabase.from("announcement_reads").select("announcement_id, user_id, acknowledged_at").eq("org_id", s.org.id) : Promise.resolve({ data: [] })]);
  const readMap = new Map((reads.data ?? []).map((r) => [r.announcement_id, r.acknowledged_at as string | null]));
  const rows = ((anns.data ?? []) as A[]).filter((a) => mgr || !a.expires_on || a.expires_on >= today);
  const fields: PeopleField[] = [
    { name: "title", label: "Título", span: 2 }, { name: "body", label: "Mensagem", type: "textarea", rows: 8 },
    { name: "audience", label: "Para quem", type: "select", options: [["todos", "Toda a equipe"], ["cargos", "Cargos específicos"], ["unidade", "Uma unidade"]] },
    { name: "unit_id", label: "Unidade (se for para uma unidade)", type: "select", allowEmpty: true, options: s.units.map((u) => [u.id, u.name]) },
    { name: "role_ids", label: "Cargos (se for para cargos)", type: "multi", options: roles.map((r) => [r.id, r.name]) },
    { name: "expires_on", label: "Exibir até (opcional)", type: "date" },
    { name: "pinned", label: "Fixar no topo", type: "checkbox" }, { name: "requires_ack", label: "Exigir confirmação de leitura (“Li e estou ciente”)", type: "checkbox" },
    { name: "publish", label: "Publicar e avisar o público agora", type: "checkbox", hint: "Desmarcado, fica como rascunho visível só para a gestão." },
  ];
  const audience = (a: A) => a.audience === "todos" ? "Toda a equipe" : a.audience === "unidade" ? `Unidade ${s.units.find((u) => u.id === a.unit_id)?.name ?? ""}` : `Cargos: ${a.role_ids.map((id) => roles.find((r) => r.id === id)?.name).filter(Boolean).join(", ")}`;
  const usersWithAccount = emps.filter((e) => e.user_id).length;
  return (
    <div className="grid gap-3">
      {can(P, "equipe.gestao", "create") && <div className="flex justify-end"><PeopleFormButton action="announcement" title="Novo comunicado" fields={fields} defaults={{ audience: "todos", publish: true }} trigger={<Button size="sm">Novo comunicado</Button>} /></div>}
      {rows.length === 0 ? <EmptyState title="Nenhum comunicado" description="Comunicados publicados aparecem aqui e geram aviso no sino de notificações de quem faz parte do público." /> : rows.map((a) => {
        const rr = (allReads.data ?? []).filter((r) => r.announcement_id === a.id);
        return (
          <Card key={a.id} className={a.pinned ? "border-primary/40" : undefined}><CardHeader><CardTitle>{a.pinned && "📌 "}{a.title}</CardTitle>
            <div className="flex items-center gap-1">{!a.published_at && <Badge variant="outline">rascunho</Badge>}{a.requires_ack && <Badge variant="warning">leitura obrigatória</Badge>}
              {can(P, "equipe.gestao", "edit") && <PeopleFormButton action="announcement" title="Editar comunicado" fields={fields} row={{ ...a, publish: !!a.published_at } as unknown as Record<string, unknown> & { id: string }} trigger={<Button size="sm" variant="ghost">Editar</Button>} />}
              {can(P, "equipe.gestao", "delete") && <DeleteButton kind="announcement" id={a.id} what="este comunicado" />}</div></CardHeader>
            <CardContent className="grid gap-2 pt-2 text-[14px]">
              <p className="whitespace-pre-line">{a.body}</p>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-[12px] text-muted">
                <span>{a.published_at ? formatDateTime(a.published_at) : "não publicado"} · {audience(a)}{a.expires_on ? ` · até ${a.expires_on.split("-").reverse().join("/")}` : ""}
                  {mgr && a.published_at && <> · {a.requires_ack ? `${rr.filter((r) => r.acknowledged_at).length} ciente(s)` : `${rr.length} leitura(s)`}{a.audience === "todos" ? ` de ${usersWithAccount}` : ""}</>}</span>
                {a.published_at && <AnnouncementRead id={a.id} requiresAck={a.requires_ack} read={readMap.has(a.id)} acked={!!readMap.get(a.id)} />}</div>
            </CardContent></Card>);
      })}
    </div>
  );
}
