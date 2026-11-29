"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { saveNamed, toggleNamed } from "@/modules/financeiro/actions";

type Item = { id: string; name: string; active: boolean; document?: string | null; phone?: string | null; email?: string | null };

export function NamedManager({ table, title, description, items, canEdit }: { table: "suppliers" | "cost_centers"; title: string; description: string; items: Item[]; canEdit: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = React.useState<Item | "new" | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [filter, setFilter] = React.useState("");
  const it = editing && editing !== "new" ? editing : null;
  const shown = items.filter((i) => i.name.toLowerCase().includes(filter.toLowerCase()));
  return (
    <Card>
      <CardHeader>
        <div><CardTitle>{title}</CardTitle><CardDescription>{description}</CardDescription></div>
        {canEdit && <Button size="sm" variant="outline" onClick={() => setEditing("new")}><Plus />Adicionar</Button>}
      </CardHeader>
      <CardContent className="space-y-2">
        {items.length > 8 && <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filtrar…" aria-label="Filtrar" />}
        <ul className="max-h-80 divide-y divide-border overflow-y-auto rounded-md border border-border">
          {shown.length === 0 && <li className="px-3 py-4 text-center text-[13px] text-muted">Nenhum cadastro.</li>}
          {shown.map((i) => (
            <li key={i.id} className="flex items-center gap-2 px-3 py-2">
              <div className="min-w-0 flex-1"><p className={`truncate text-sm ${i.active ? "" : "text-subtle line-through"}`}>{i.name}</p>
                {(i.document || i.phone) && <p className="truncate text-[11px] text-subtle">{[i.document, i.phone, i.email].filter(Boolean).join(" · ")}</p>}</div>
              {canEdit && <Button size="icon" variant="ghost" className="size-8" onClick={() => setEditing(i)} aria-label={`Editar ${i.name}`}><Pencil /></Button>}
              <Switch checked={i.active} disabled={!canEdit} aria-label={`${i.active ? "Desativar" : "Ativar"} ${i.name}`}
                onCheckedChange={async (v) => { const r = await toggleNamed(table, i.id, v); if (r.ok) { toast.success(r.message); router.refresh(); } else toast.error(r.error); }} />
            </li>
          ))}
        </ul>
      </CardContent>
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && (
          <DialogContent title={it ? "Editar" : "Adicionar"}>
            <form className="grid gap-4 p-5" onSubmit={async (e) => {
              e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
              setBusy(true); const r = await saveNamed(table, { id: it?.id, name: f.name!, document: f.document, phone: f.phone, email: f.email }); setBusy(false);
              if (r.ok) { toast.success(r.message); setEditing(null); router.refresh(); } else toast.error(r.error);
            }}>
              <Field label="Nome" htmlFor="n-name"><Input id="n-name" name="name" defaultValue={it?.name ?? ""} autoFocus /></Field>
              {table === "suppliers" && (<div className="grid gap-4 sm:grid-cols-3">
                <Field label="CNPJ/CPF" htmlFor="n-doc"><Input id="n-doc" name="document" defaultValue={it?.document ?? ""} /></Field>
                <Field label="Telefone" htmlFor="n-phone"><Input id="n-phone" name="phone" defaultValue={it?.phone ?? ""} /></Field>
                <Field label="E-mail" htmlFor="n-email"><Input id="n-email" name="email" defaultValue={it?.email ?? ""} /></Field>
              </div>)}
              <div className="flex justify-end"><Button type="submit" loading={busy}>Salvar</Button></div>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </Card>
  );
}
