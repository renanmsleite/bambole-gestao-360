"use client";
import * as React from "react";
import { toast } from "sonner";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { SubmitButton, fieldError } from "@/components/ui/form-bits";
import { ConfirmAction } from "@/components/ui/confirm";
import { DataTable } from "@/components/ui/data-table";
import { saveUnit, toggleUnit } from "@/modules/configuracoes/actions";
import { ActionForm } from "./action-form";

type Unit = { id: string; name: string; code: string | null; address: string | null; phone: string | null; active: boolean };

export function UnitsManager({ units, canCreate, canEdit }: { units: Unit[]; canCreate: boolean; canEdit: boolean }) {
  const [editing, setEditing] = React.useState<Unit | "new" | null>(null);
  const u = editing && editing !== "new" ? editing : null;
  return (
    <>
      <p className="mb-4 max-w-2xl text-sm text-muted">Cada loja é uma unidade. Vendas, financeiro, estoque e equipe podem ser filtrados por unidade, e usuários podem ser restritos a uma unidade específica.</p>
      <DataTable rows={units} rowKey={(r) => r.id} exportName="unidades" searchPlaceholder="Pesquisar unidade…"
        toolbar={canCreate ? <Button size="sm" onClick={() => setEditing("new")}><Plus />Nova unidade</Button> : undefined}
        columns={[
          { key: "name", header: "Unidade", value: (r) => r.name, sortable: true, cell: (r) => <span className="font-medium">{r.name}</span> },
          { key: "address", header: "Endereço", value: (r) => r.address, cell: (r) => <span className="text-muted">{r.address ?? "—"}</span> },
          { key: "phone", header: "Telefone", value: (r) => r.phone, cell: (r) => r.phone ?? "—" },
          { key: "active", header: "Situação", value: (r) => (r.active ? "Ativa" : "Inativa"), cell: (r) => <Badge variant={r.active ? "success" : "outline"}>{r.active ? "Ativa" : "Inativa"}</Badge> },
          { key: "actions", header: "", cell: (r) => canEdit && (
            <div className="flex justify-end gap-1">
              <Button variant="ghost" size="sm" onClick={() => setEditing(r)}><Pencil />Editar</Button>
              <ConfirmAction danger={r.active} title={r.active ? "Desativar unidade?" : "Reativar unidade?"}
                description={r.active ? "A unidade deixa de aparecer nos lançamentos. O histórico é preservado." : "A unidade voltará a aparecer nos lançamentos."}
                confirmLabel={r.active ? "Desativar" : "Reativar"}
                onConfirm={async () => { const res = await toggleUnit(r.id, !r.active); if (res.ok) toast.success(res.message); else toast.error(res.error); }}
                trigger={<Button variant="ghost" size="sm">{r.active ? "Desativar" : "Reativar"}</Button>} />
            </div>) },
        ]} />
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && (
          <DialogContent title={u ? "Editar unidade" : "Nova unidade"}>
            <ActionForm action={saveUnit} className="grid gap-4 p-5" onSuccess={() => setEditing(null)}>
              {(st) => (<>
                <input type="hidden" name="id" value={u?.id ?? ""} />
                <Field label="Nome" htmlFor="u-name" error={fieldError(st, "name")}><Input id="u-name" name="name" defaultValue={u?.name ?? ""} autoFocus /></Field>
                <Field label="Código" htmlFor="u-code"><Input id="u-code" name="code" defaultValue={u?.code ?? ""} /></Field>
                <Field label="Endereço" htmlFor="u-address"><Input id="u-address" name="address" defaultValue={u?.address ?? ""} /></Field>
                <Field label="Telefone" htmlFor="u-phone"><Input id="u-phone" name="phone" defaultValue={u?.phone ?? ""} /></Field>
                <div className="flex justify-end"><SubmitButton>Salvar</SubmitButton></div>
              </>)}
            </ActionForm>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
