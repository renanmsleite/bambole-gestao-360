"use client";
import * as React from "react";
import { toast } from "sonner";
import { KeyRound, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { SubmitButton, fieldError } from "@/components/ui/form-bits";
import { ConfirmAction } from "@/components/ui/confirm";
import { DataTable } from "@/components/ui/data-table";
import { inviteMember, updateMember, setMemberOverride } from "@/modules/configuracoes/actions";
import { ACTIONS, ACTION_LABELS, ROLES, ROLE_LABELS, type AppRole, type PermAction } from "@/lib/permissions";
import { ActionForm } from "./action-form";

type Member = { id: string; user_id: string; role: AppRole; unit_id: string | null; job_title: string | null; active: boolean; name: string; email: string };
type Override = { membership_id: string; permission_key: string } & Record<`can_${PermAction}`, boolean | null>;

export function MembersManager({ members, units, me, myRole, catalog, overrides, canCreate, canEdit }: {
  members: Member[]; units: { id: string; name: string }[]; me: string; myRole: AppRole;
  catalog: { key: string; label: string; module: string }[]; overrides: Override[]; canCreate: boolean; canEdit: boolean;
}) {
  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [exceptionsFor, setExceptionsFor] = React.useState<Member | null>(null);
  const assignable = ROLES.filter((r) => r !== "proprietario" || myRole === "proprietario");
  const run = async (p: Promise<{ ok: boolean; message?: string; error?: string }>) => { const r = await p; if (r.ok) toast.success(r.message); else toast.error(r.error); };

  return (
    <>
      <DataTable rows={members} rowKey={(r) => r.id} exportName="usuarios" searchPlaceholder="Pesquisar por nome ou e-mail…"
        toolbar={canCreate ? <Button size="sm" onClick={() => setInviteOpen(true)}><UserPlus />Convidar usuário</Button> : undefined}
        columns={[
          { key: "name", header: "Usuário", value: (r) => `${r.name} ${r.email}`, sortable: true, cell: (r) => (
            <div><p className="font-medium">{r.name}{r.user_id === me && <span className="ml-1.5 text-[12px] text-subtle">(você)</span>}</p><p className="text-[12px] text-muted">{r.email}</p></div>) },
          { key: "role", header: "Perfil", value: (r) => ROLE_LABELS[r.role], cell: (r) => {
            const locked = !canEdit || r.user_id === me || (r.role === "proprietario" && myRole !== "proprietario");
            return locked ? <Badge variant={r.role === "proprietario" ? "accent" : "default"}>{ROLE_LABELS[r.role]}</Badge> : (
              <NativeSelect className="h-8 w-40" value={r.role} aria-label={`Perfil de ${r.name}`} onChange={(e) => run(updateMember(r.id, { role: e.target.value }))}>
                {assignable.map((x) => <option key={x} value={x}>{ROLE_LABELS[x]}</option>)}
              </NativeSelect>);
          } },
          { key: "unit", header: "Unidade", value: (r) => units.find((u) => u.id === r.unit_id)?.name ?? "Todas", cell: (r) =>
            canEdit && r.user_id !== me && units.length > 1 ? (
              <NativeSelect className="h-8 w-44" value={r.unit_id ?? ""} aria-label={`Unidade de ${r.name}`} onChange={(e) => run(updateMember(r.id, { unit_id: e.target.value || null }))}>
                <option value="">Todas</option>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </NativeSelect>) : (units.find((u) => u.id === r.unit_id)?.name ?? "Todas") },
          { key: "status", header: "Situação", value: (r) => (r.active ? "Ativo" : "Inativo"), cell: (r) => <Badge variant={r.active ? "success" : "outline"}>{r.active ? "Ativo" : "Inativo"}</Badge> },
          { key: "x", header: "", cell: (r) => canEdit && r.user_id !== me && (r.role !== "proprietario" || myRole === "proprietario") && (
            <div className="flex justify-end gap-1">
              {r.role !== "proprietario" && <Button variant="ghost" size="sm" onClick={() => setExceptionsFor(r)}><KeyRound />Exceções</Button>}
              <ConfirmAction danger={r.active} title={r.active ? `Desativar ${r.name}?` : `Reativar ${r.name}?`}
                description={r.active ? "O acesso é bloqueado imediatamente. Os registros feitos por este usuário são preservados." : "O usuário volta a acessar com o perfil atual."}
                confirmLabel={r.active ? "Desativar" : "Reativar"} onConfirm={() => run(updateMember(r.id, { active: !r.active }))}
                trigger={<Button variant="ghost" size="sm">{r.active ? "Desativar" : "Reativar"}</Button>} />
            </div>) },
        ]} />

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent title="Convidar usuário" description="A pessoa recebe um e-mail para definir a senha.">
          <ActionForm action={inviteMember} className="grid gap-4 p-5" onSuccess={() => setInviteOpen(false)}>
            {(st) => (<>
              <Field label="Nome" htmlFor="i-name" error={fieldError(st, "full_name")}><Input id="i-name" name="full_name" autoFocus /></Field>
              <Field label="E-mail" htmlFor="i-email" error={fieldError(st, "email")}><Input id="i-email" name="email" type="email" /></Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Perfil" htmlFor="i-role"><NativeSelect id="i-role" name="role" defaultValue="vendedor">{assignable.map((x) => <option key={x} value={x}>{ROLE_LABELS[x]}</option>)}</NativeSelect></Field>
                <Field label="Cargo" htmlFor="i-job"><Input id="i-job" name="job_title" placeholder="Vendedora, gerente…" /></Field>
              </div>
              {units.length > 1 && (
                <Field label="Unidade" htmlFor="i-unit" hint="Restringe o acesso a uma loja."><NativeSelect id="i-unit" name="unit_id" defaultValue=""><option value="">Todas</option>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</NativeSelect></Field>
              )}
              <div className="flex justify-end"><SubmitButton>Enviar convite</SubmitButton></div>
            </>)}
          </ActionForm>
        </DialogContent>
      </Dialog>

      <Dialog open={exceptionsFor !== null} onOpenChange={(o) => !o && setExceptionsFor(null)}>
        {exceptionsFor && (
          <DialogContent title={`Exceções de ${exceptionsFor.name}`} description={`Sobrepõem o perfil ${ROLE_LABELS[exceptionsFor.role]} só para esta pessoa.`} className="max-w-3xl">
            <div className="overflow-x-auto p-5">
              <table className="w-full text-sm">
                <thead className="text-left text-[12px] text-muted"><tr><th className="py-2 font-medium">Módulo / funcionalidade</th>
                  {ACTIONS.map((a) => <th key={a} className="py-2 text-center font-medium">{ACTION_LABELS[a]}</th>)}</tr></thead>
                <tbody className="divide-y divide-border">
                  {catalog.map((c) => {
                    const ov = overrides.find((o) => o.membership_id === exceptionsFor.id && o.permission_key === c.key);
                    const current = Object.fromEntries(ACTIONS.map((a) => [a, ov ? ov[`can_${a}`] : null])) as Record<PermAction, boolean | null>;
                    return (
                      <tr key={c.key}>
                        <td className="py-2 pr-3">{c.label}</td>
                        {ACTIONS.map((a) => (
                          <td key={a} className="py-1.5 text-center">
                            <select aria-label={`${c.label} · ${ACTION_LABELS[a]}`} defaultValue={current[a] === null ? "" : current[a] ? "1" : "0"}
                              className="h-7 rounded border border-border-strong bg-surface px-1 text-[12px]"
                              onChange={(e) => run(setMemberOverride(exceptionsFor.id, c.key, { ...current, [a]: e.target.value === "" ? null : e.target.value === "1" }))}>
                              <option value="">Perfil</option><option value="1">Sim</option><option value="0">Não</option>
                            </select>
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
