"use client";
import * as React from "react";
import { toast } from "sonner";
import { Check, Pencil, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { saveReference, toggleReference } from "@/modules/configuracoes/actions";

type Item = { id: string; name: string; active: boolean };

export function ReferenceList({ table, title, description, items, create, edit }: {
  table: "sales_channels" | "brands"; title: string; description: string; items: Item[]; create: boolean; edit: boolean;
}) {
  const [newName, setNewName] = React.useState("");
  const [editing, setEditing] = React.useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [filter, setFilter] = React.useState("");

  const run = async (p: Promise<{ ok: boolean; message?: string; error?: string }>) => {
    setBusy(true); const r = await p; setBusy(false);
    if (r.ok) toast.success(r.message); else toast.error(r.error);
    return r.ok;
  };
  const shown = items.filter((i) => i.name.toLowerCase().includes(filter.toLowerCase()));

  return (
    <Card>
      <CardHeader><div><CardTitle>{title}</CardTitle><CardDescription>{description}</CardDescription></div></CardHeader>
      <CardContent className="space-y-3">
        {create && (
          <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (await run(saveReference(table, null, newName))) setNewName(""); }}>
            <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Novo nome…" aria-label={`Novo item em ${title}`} />
            <Button type="submit" loading={busy} disabled={!newName.trim()}><Plus />Adicionar</Button>
          </form>
        )}
        {items.length > 8 && <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filtrar…" aria-label="Filtrar" />}
        <ul className="divide-y divide-border rounded-md border border-border">
          {shown.length === 0 && <li className="px-3 py-4 text-center text-[13px] text-muted">Nenhum item.</li>}
          {shown.map((i) => (
            <li key={i.id} className="flex items-center gap-2 px-3 py-2">
              {editing?.id === i.id ? (
                <form className="flex flex-1 gap-1" onSubmit={async (e) => { e.preventDefault(); if (await run(saveReference(table, i.id, editing.name))) setEditing(null); }}>
                  <Input value={editing.name} onChange={(e) => setEditing({ id: i.id, name: e.target.value })} autoFocus className="h-8" aria-label="Nome" />
                  <Button type="submit" size="icon" variant="ghost" className="size-8" aria-label="Salvar"><Check /></Button>
                  <Button type="button" size="icon" variant="ghost" className="size-8" onClick={() => setEditing(null)} aria-label="Cancelar"><X /></Button>
                </form>
              ) : (
                <>
                  <span className={`flex-1 text-sm ${i.active ? "" : "text-subtle line-through"}`}>{i.name}</span>
                  {edit && <Button size="icon" variant="ghost" className="size-8" onClick={() => setEditing({ id: i.id, name: i.name })} aria-label={`Renomear ${i.name}`}><Pencil /></Button>}
                  <Switch checked={i.active} disabled={!edit || busy} onCheckedChange={(v) => run(toggleReference(table, i.id, v))} aria-label={`${i.active ? "Desativar" : "Ativar"} ${i.name}`} />
                </>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
