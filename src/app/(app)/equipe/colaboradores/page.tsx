import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import { CONTRACT_LABEL, EMPLOYEE_STATUS } from "@/lib/people";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { loadPeople } from "@/modules/agenda/queries";
import { loadEmployees, loadJobRoles, loadSellers, nameOf } from "@/modules/equipe/queries";
import { employeeFields } from "@/modules/equipe/fields";
import { PeopleFormButton } from "@/modules/equipe/ui/form";
import { SimpleAction } from "@/modules/equipe/ui/controls";

export const metadata: Metadata = { title: "Colaboradores" };

export default async function EmployeesPage({ searchParams }: { searchParams: Promise<{ todos?: string; q?: string }> }) {
  const sp = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  const [emps, roles, sellers, people, members] = await Promise.all([loadEmployees(s.org.id, sp.todos === "1"), loadJobRoles(s.org.id), loadSellers(s.org.id), loadPeople(s.org.id),
    supabase.from("memberships").select("user_id, role").eq("org_id", s.org.id).eq("is_api", false)]);
  const q = (sp.q ?? "").toLowerCase();
  const rows = emps.filter((e) => !q || nameOf(e).toLowerCase().includes(q) || e.full_name.toLowerCase().includes(q) || (e.job_roles?.name ?? "").toLowerCase().includes(q));
  const roleOf = new Map((members.data ?? []).map((m) => [m.user_id, m.role]));
  const opts = { roles: roles.filter((r) => r.active).map((r) => [r.id, r.name] as [string, string]), units: s.units.map((u) => [u.id, u.name] as [string, string]),
    users: people.map((p) => [p.id, p.name] as [string, string]), sellers: sellers.map((x) => [x.id, x.name] as [string, string]), managers: emps.map((e) => [e.id, nameOf(e)] as [string, string]) };
  const canCreate = can(s.permissions, "equipe", "create");
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <form className="flex gap-2"><input name="q" defaultValue={sp.q} placeholder="Buscar por nome ou cargo" aria-label="Buscar" className="h-8 w-56 rounded-md border border-border bg-surface px-2 text-[13px]" />
          <label className="flex items-center gap-1 text-[12px] text-muted"><input type="checkbox" name="todos" value="1" defaultChecked={sp.todos === "1"} /> incluir desligados</label>
          <Button size="sm" variant="outline" type="submit">Filtrar</Button></form>
        {canCreate && <div className="flex gap-2"><SimpleAction action="importMembers" label="Criar fichas dos usuários" />
          <PeopleFormButton action="employee" title="Novo colaborador" fields={employeeFields(opts)} defaults={{ status: "ativo", contract_type: "clt", unit_id: s.unitId ?? s.units[0]?.id }} trigger={<Button size="sm">Novo colaborador</Button>} /></div>}
      </div>
      {rows.length === 0 ? <EmptyState title="Nenhum colaborador" description={canCreate ? "Cadastre a equipe ou crie as fichas a partir dos usuários da plataforma." : "A gestão ainda não cadastrou a equipe."} /> : (
        <Card><CardContent className="overflow-x-auto p-0">
          <table className="w-full text-[13px]"><thead className="border-b border-border text-left text-[12px] text-muted"><tr>
            <th className="px-3 py-2">Nome</th><th className="px-3 py-2">Cargo</th><th className="px-3 py-2">Unidade</th><th className="px-3 py-2">Vínculo</th><th className="px-3 py-2">Admissão</th><th className="px-3 py-2">Acesso</th><th className="px-3 py-2">Situação</th></tr></thead>
            <tbody className="divide-y divide-border">{rows.map((e) => (
              <tr key={e.id} className="hover:bg-surface-2/50">
                <td className="px-3 py-2"><Link href={`/equipe/colaboradores/${e.id}`} className="font-medium hover:underline">{nameOf(e)}</Link>{e.display_name && <span className="block text-[11px] text-muted">{e.full_name}</span>}</td>
                <td className="px-3 py-2">{e.job_roles?.name ?? <span className="text-muted">—</span>}</td><td className="px-3 py-2">{e.units?.name ?? "—"}</td>
                <td className="px-3 py-2">{CONTRACT_LABEL[e.contract_type]}</td><td className="px-3 py-2">{e.hire_date ? formatDate(e.hire_date) : "—"}</td>
                <td className="px-3 py-2 text-[12px]">{e.user_id ? (roleOf.get(e.user_id) ?? "—") : <span className="text-muted">sem usuário</span>}{e.seller_id && <span className="text-muted"> · vendedor</span>}</td>
                <td className="px-3 py-2"><Badge variant={e.status === "ativo" ? "success" : e.status === "afastado" ? "warning" : "outline"}>{EMPLOYEE_STATUS[e.status]}</Badge></td>
              </tr>))}</tbody></table>
        </CardContent></Card>)}
    </div>
  );
}
