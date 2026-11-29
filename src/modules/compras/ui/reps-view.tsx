"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { DataTable } from "@/components/ui/data-table";
import { saveRep, toggleRep } from "@/modules/compras/actions";

export interface RepRow { id: string; name: string; company: string | null; phone: string | null; whatsapp: string | null; email: string | null; region: string | null; notes: string | null; active: boolean; supplier_ids: string[] }

export function RepsView({ rows, suppliers, canEdit }: { rows: RepRow[]; suppliers: { id: string; name: string }[]; canEdit: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = React.useState<RepRow | "new" | null>(null);
  const [sel, setSel] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const r = editing && editing !== "new" ? editing : null;
  const supName = new Map(suppliers.map((s) => [s.id, s.name]));
  const open = (x: RepRow | "new") => { setSel(x === "new" ? [] : x.supplier_ids); setErrors({}); setEditing(x); };
  const wa = (n: string) => `https://wa.me/55${n.replace(/\D/g, "").replace(/^55/, "")}`;
  return (
    <>
      <DataTable rows={rows} rowKey={(x) => x.id} exportName="representantes" searchPlaceholder="Nome, empresa, região…"
        toolbar={canEdit ? <Button size="sm" onClick={() => open("new")}><Plus />Novo representante</Button> : undefined}
        emptyTitle="Nenhum representante" emptyDescription="Cadastre os representantes comerciais e vincule aos fornecedores."
        columns={[
          { key: "name", header: "Representante", sortable: true, value: (x) => `${x.name} ${x.company ?? ""}`, cell: (x) => <div><p className={`font-medium ${x.active ? "" : "text-subtle line-through"}`}>{x.name}</p><p className="text-[11px] text-subtle">{x.company ?? ""}</p></div> },
          { key: "region", header: "Região", value: (x) => x.region, cell: (x) => x.region ?? "—" },
          { key: "contact", header: "Contato", value: (x) => `${x.phone ?? ""} ${x.email ?? ""}`, cell: (x) => <div className="text-[13px]">{x.whatsapp && <a href={wa(x.whatsapp)} target="_blank" rel="noopener" className="underline">WhatsApp</a>}{x.whatsapp && x.email && " · "}{x.email && <a href={`mailto:${x.email}`} className="underline">{x.email}</a>}{!x.whatsapp && !x.email && (x.phone ?? "—")}</div> },
          { key: "sup", header: "Fornecedores", value: (x) => x.supplier_ids.map((i) => supName.get(i)).join(", "), cell: (x) => <span className="text-[13px]">{x.supplier_ids.map((i) => supName.get(i)).filter(Boolean).join(", ") || "—"}</span> },
          { key: "status", header: "", cell: (x) => canEdit && <div className="flex justify-end gap-1">
            <Button variant="ghost" size="sm" onClick={() => open(x)}><Pencil />Editar</Button>
            <Button variant="ghost" size="sm" onClick={async () => { const res = await toggleRep(x.id, !x.active); if (res.ok) { toast.success(res.message); router.refresh(); } else toast.error(res.error); }}>{x.active ? "Desativar" : "Reativar"}</Button>
            {!x.active && <Badge variant="outline">Inativo</Badge>}</div> },
        ]} />
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && (
          <DialogContent title={r ? "Editar representante" : "Novo representante"} className="max-w-xl">
            <form className="grid gap-4 p-5" onSubmit={async (e) => {
              e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
              setBusy(true); const res = await saveRep({ ...f, id: r?.id, supplier_ids: sel } as never); setBusy(false);
              if (res.ok) { toast.success(res.message); setEditing(null); router.refresh(); } else { setErrors(res.fieldErrors ?? {}); toast.error(res.error); }
            }}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nome" htmlFor="r-name" error={errors.name}><Input id="r-name" name="name" defaultValue={r?.name ?? ""} autoFocus /></Field>
                <Field label="Empresa de representação" htmlFor="r-co"><Input id="r-co" name="company" defaultValue={r?.company ?? ""} /></Field>
                <Field label="Telefone" htmlFor="r-ph"><Input id="r-ph" name="phone" defaultValue={r?.phone ?? ""} /></Field>
                <Field label="WhatsApp" htmlFor="r-wa"><Input id="r-wa" name="whatsapp" defaultValue={r?.whatsapp ?? ""} /></Field>
                <Field label="E-mail" htmlFor="r-em" error={errors.email}><Input id="r-em" name="email" type="email" defaultValue={r?.email ?? ""} /></Field>
                <Field label="Região de atuação" htmlFor="r-rg"><Input id="r-rg" name="region" defaultValue={r?.region ?? ""} placeholder="Ribeirão Preto e região" /></Field>
              </div>
              <div><p className="mb-1.5 text-[13px] font-medium">Fornecedores que representa</p>
                <div className="flex flex-wrap gap-1.5">{suppliers.map((s) => { const on = sel.includes(s.id); return (
                  <button key={s.id} type="button" aria-pressed={on} onClick={() => setSel((a) => on ? a.filter((x) => x !== s.id) : [...a, s.id])}
                    className={`rounded-full border px-2.5 py-1 text-[12px] ${on ? "border-primary bg-primary text-primary-foreground" : "border-border-strong hover:bg-surface-2"}`}>{s.name}</button>); })}
                  {suppliers.length === 0 && <p className="text-[12px] text-muted">Cadastre fornecedores primeiro.</p>}</div></div>
              <Field label="Observações" htmlFor="r-notes"><Textarea id="r-notes" name="notes" rows={2} defaultValue={r?.notes ?? ""} placeholder="Dias de visita, comissão, preferências…" /></Field>
              <div className="flex justify-end"><Button type="submit" loading={busy}>Salvar</Button></div>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
