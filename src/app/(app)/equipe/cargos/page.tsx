import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can, ROLE_LABELS, type AppRole } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { DEPARTMENT_LABEL, DEPARTMENTS } from "@/lib/productivity";
import { loadEmployees, loadJobRoles } from "@/modules/equipe/queries";
import { PeopleFormButton, type PeopleField } from "@/modules/equipe/ui/form";
import { DeleteButton } from "@/modules/equipe/ui/controls";

export const metadata: Metadata = { title: "Cargos e permissões" };
const PERMS: [string, string][] = [
  ["equipe", "Ver a equipe (diretório profissional). Criar/editar fichas exige criar/editar."],
  ["equipe.gestao", "Cargos, escalas, ajustes de jornada, aprovar folgas e férias, metas individuais, comunicados e checklists."],
  ["equipe.dados_pessoais", "CPF, contatos pessoais, endereço, emergência e documentos confidenciais (atestados, advertências, identificação)."],
  ["equipe.remuneracao", "Salários e comissões de todos; editar permite fechar comissões."],
  ["equipe.avaliacoes", "Ver e registrar avaliações de qualquer colaborador."],
  ["equipe.universidade", "Criar e editar trilhas, aulas e provas da Universidade Bambolê."],
];

export default async function RolesPage() {
  const s = await getSession();
  const [roles, emps] = await Promise.all([loadJobRoles(s.org.id), loadEmployees(s.org.id)]);
  const P = s.permissions;
  const fields: PeopleField[] = [
    { name: "name", label: "Nome do cargo" }, { name: "department", label: "Departamento", type: "select", allowEmpty: true, options: DEPARTMENTS },
    { name: "suggested_role", label: "Perfil de acesso sugerido", type: "select", allowEmpty: true, options: (["administrador", "financeiro", "marketing", "vendedor", "colaborador"] as AppRole[]).map((r) => [r, ROLE_LABELS[r]]),
      hint: "Referência para quem convida o usuário; o acesso real é definido em Configurações › Usuários." },
    { name: "active", label: "Cargo ativo", type: "checkbox" },
    { name: "description", label: "Descrição", type: "textarea" }, { name: "responsibilities", label: "Responsabilidades (uma por linha)", type: "textarea", rows: 6 },
  ];
  return (
    <div className="grid gap-3 lg:grid-cols-3">
      <div className="grid content-start gap-3 lg:col-span-2">
        <div className="flex justify-between"><h2 className="text-base font-semibold">Cargos</h2>
          {can(P, "equipe.gestao", "create") && <PeopleFormButton action="jobRole" title="Novo cargo" fields={fields} defaults={{ active: true }} trigger={<Button size="sm">Novo cargo</Button>} />}</div>
        {roles.length === 0 ? <EmptyState title="Nenhum cargo" description="Cadastre os cargos (vendedora, caixa, gerente, estoquista...) com as responsabilidades de cada um." /> : roles.map((r) => (
          <Card key={r.id}><CardHeader><CardTitle>{r.name}{!r.active && <span className="text-[11px] font-normal text-muted"> · inativo</span>}</CardTitle>
            <div className="flex items-center gap-1">{can(P, "equipe.gestao", "edit") && <PeopleFormButton action="jobRole" title="Editar cargo" fields={fields} row={r as unknown as Record<string, unknown> & { id: string }} trigger={<Button size="sm" variant="ghost">Editar</Button>} />}
              {can(P, "equipe.gestao", "delete") && <DeleteButton kind="jobRole" id={r.id} what={`o cargo ${r.name}`} />}</div></CardHeader>
            <CardContent className="pt-2 text-[13px]">
              <p className="text-[12px] text-muted">{r.department ? DEPARTMENT_LABEL[r.department] : "Sem departamento"} · {emps.filter((e) => e.job_role_id === r.id).length} pessoa(s){r.suggested_role ? ` · acesso sugerido: ${ROLE_LABELS[r.suggested_role as AppRole]}` : ""}</p>
              {r.description && <p className="mt-1">{r.description}</p>}
              {r.responsibilities.length > 0 && <ul className="mt-1 list-disc pl-5">{r.responsibilities.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>}
            </CardContent></Card>))}
      </div>
      <Card className="h-fit"><CardHeader><CardTitle>Permissões da Equipe</CardTitle></CardHeader>
        <CardContent className="grid gap-2 pt-2 text-[13px]">
          <p className="text-muted">As permissões ficam num lugar só, por perfil e com exceções por pessoa. Cada pessoa sempre vê a própria ficha, escala, jornada, metas, avaliações compartilhadas e documentos liberados.</p>
          {PERMS.map(([k, d]) => <div key={k}><code className="text-[12px]">{k}</code><p className="text-[12px] text-muted">{d}</p></div>)}
          {can(P, "configuracoes.usuarios") ? <div className="flex gap-3 pt-1"><Link href="/configuracoes/permissoes" className="underline">Matriz por perfil</Link><Link href="/configuracoes/usuarios" className="underline">Usuários e exceções</Link></div>
            : <p className="text-[12px] text-muted">Alterar permissões exige acesso a Configurações › Usuários e permissões.</p>}
        </CardContent></Card>
    </div>
  );
}
