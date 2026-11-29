"use client";
import * as React from "react";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { SubmitButton, fieldError } from "@/components/ui/form-bits";
import { DataTable } from "@/components/ui/data-table";
import { saveAccount } from "@/modules/configuracoes/actions";
import { formatBRL } from "@/lib/format";
import { ActionForm } from "./action-form";

type Account = { id: string; name: string; type: string; opening_balance: number; unit_id: string | null; active: boolean };
const TYPES: Record<string, string> = { caixa: "Caixa", banco: "Banco", carteira_digital: "Carteira digital", adquirente: "Adquirente (maquininha)" };
const DRE: Record<string, string> = { receita: "Receita", custo_mercadoria: "Custo de mercadoria", despesa_operacional: "Despesa operacional",
  despesa_financeira: "Despesa financeira", investimento: "Investimento", retirada_socios: "Retirada de sócios", outros: "Outros" };

export function AccountsManager({ accounts, categories, units, canEdit, canCreate }: {
  accounts: Account[]; categories: { id: string; name: string; kind: string; dre_group: string }[]; units: { id: string; name: string }[]; canEdit: boolean; canCreate: boolean;
}) {
  const [editing, setEditing] = React.useState<Account | "new" | null>(null);
  const a = editing && editing !== "new" ? editing : null;
  return (
    <div className="grid gap-6">
      <div>
        <p className="mb-4 max-w-2xl text-sm text-muted">O saldo financeiro da Central = soma dos saldos iniciais + tudo que foi recebido − tudo que foi pago. Informe o saldo de cada conta na data em que começou a usar a plataforma.</p>
        <DataTable rows={accounts} rowKey={(r) => r.id} exportName="contas-financeiras"
          toolbar={canCreate ? <Button size="sm" onClick={() => setEditing("new")}><Plus />Nova conta</Button> : undefined}
          columns={[
            { key: "name", header: "Conta", value: (r) => r.name, sortable: true, cell: (r) => <span className="font-medium">{r.name}</span> },
            { key: "type", header: "Tipo", value: (r) => TYPES[r.type], cell: (r) => TYPES[r.type] },
            { key: "opening", header: "Saldo inicial", align: "right", value: (r) => r.opening_balance, cell: (r) => formatBRL(r.opening_balance) },
            { key: "active", header: "Situação", value: (r) => (r.active ? "Ativa" : "Inativa"), cell: (r) => <Badge variant={r.active ? "success" : "outline"}>{r.active ? "Ativa" : "Inativa"}</Badge> },
            { key: "x", header: "", cell: (r) => canEdit && <Button variant="ghost" size="sm" onClick={() => setEditing(r)}><Pencil />Editar</Button> },
          ]} />
      </div>
      <Card>
        <CardHeader><div><CardTitle>Plano de categorias</CardTitle><CardDescription>Cada categoria define em que linha do resultado (DRE) o lançamento entra. A edição completa chega com o módulo Financeiro.</CardDescription></div></CardHeader>
        <CardContent>
          <div className="grid gap-x-8 gap-y-1 sm:grid-cols-2">
            {categories.map((c) => (
              <div key={c.id} className="flex items-center justify-between border-b border-border py-1.5 text-sm">
                <span>{c.name}</span><span className="text-[12px] text-muted">{c.kind === "pagar" ? "Saída" : "Entrada"} · {DRE[c.dre_group]}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && (
          <DialogContent title={a ? "Editar conta" : "Nova conta"}>
            <ActionForm action={saveAccount} className="grid gap-4 p-5" onSuccess={() => setEditing(null)}>
              {(st) => (<>
                <input type="hidden" name="id" value={a?.id ?? ""} />
                <Field label="Nome" htmlFor="a-name" error={fieldError(st, "name")}><Input id="a-name" name="name" defaultValue={a?.name ?? ""} placeholder="Itaú, Caixa da loja, Stone…" autoFocus /></Field>
                <Field label="Tipo" htmlFor="a-type"><NativeSelect id="a-type" name="type" defaultValue={a?.type ?? "banco"}>{Object.entries(TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
                <Field label="Saldo inicial (R$)" htmlFor="a-ob" error={fieldError(st, "opening_balance")} hint="Pode ser negativo (ex.: cheque especial).">
                  <Input id="a-ob" name="opening_balance" inputMode="decimal" defaultValue={a ? String(a.opening_balance).replace(".", ",") : "0"} />
                </Field>
                {units.length > 1 && (
                  <Field label="Unidade" htmlFor="a-unit"><NativeSelect id="a-unit" name="unit_id" defaultValue={a?.unit_id ?? ""}><option value="">Empresa</option>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</NativeSelect></Field>
                )}
                <div className="flex justify-end"><SubmitButton>Salvar</SubmitButton></div>
              </>)}
            </ActionForm>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
