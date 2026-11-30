"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { DEPARTMENTS, PROJECT_STATUS, PROJECT_TEMPLATES } from "@/lib/productivity";
import { saveProject } from "@/modules/agenda/actions";

type P = Partial<{ id: string; name: string; description: string | null; department: string | null; owner_id: string | null; status: string; start_on: string | null; due_on: string | null; color: string }>;
export function ProjectButton({ people, project, label }: { people: { id: string; name: string }[]; project?: P; label?: string }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [tpl, setTpl] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const t = tpl ? PROJECT_TEMPLATES[tpl] : null;
  const v = (k: keyof P) => (project?.[k] === null || project?.[k] === undefined ? "" : String(project[k]));
  return (<>
    {project ? <Button size="sm" variant="outline" onClick={() => setOpen(true)}><Pencil />Editar projeto</Button> : <Button size="sm" onClick={() => setOpen(true)}><Plus />{label ?? "Novo projeto"}</Button>}
    <Dialog open={open} onOpenChange={setOpen}>{open && <DialogContent title={project ? "Editar projeto" : "Novo projeto"} className="max-w-2xl">
      <form className="grid gap-3 p-5" onSubmit={async (e) => {
        e.preventDefault(); const f: Record<string, unknown> = Object.fromEntries(new FormData(e.currentTarget)); f.template_key = tpl || "";
        setBusy(true); const r = await saveProject(f, project?.id); setBusy(false);
        if (r.ok) { toast.success(r.message); setOpen(false); router.push(`/agenda/projetos/${r.data!.id}`); router.refresh(); } else toast.error(r.error);
      }}>
        {!project && <Field label="Começar de um modelo" htmlFor="p-tpl"><NativeSelect id="p-tpl" value={tpl} onChange={(e) => setTpl(e.target.value)}><option value="">Projeto em branco</option>
          {Object.entries(PROJECT_TEMPLATES).map(([k, x]) => <option key={k} value={k}>{x.name} ({x.tasks.length} tarefas)</option>)}</NativeSelect></Field>}
        {t && <p className="rounded-md bg-surface-2 p-2 text-[12px] text-muted">{t.description} Tarefas com prazos relativos ao início e dependências: {t.tasks.map((x) => x.t).join("; ")}.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome" htmlFor="p-name" className="sm:col-span-2"><Input key={tpl} id="p-name" name="name" defaultValue={v("name") || t?.name || ""} /></Field>
          <Field label="Departamento" htmlFor="p-dept"><NativeSelect key={tpl + "d"} id="p-dept" name="department" defaultValue={v("department") || t?.department || ""}><option value="">—</option>{DEPARTMENTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
          <Field label="Responsável" htmlFor="p-owner"><NativeSelect id="p-owner" name="owner_id" defaultValue={v("owner_id")}><option value="">Eu</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</NativeSelect></Field>
          <Field label="Início" htmlFor="p-start"><Input id="p-start" name="start_on" type="date" defaultValue={v("start_on")} /></Field>
          <Field label="Prazo final" htmlFor="p-due" hint={t ? `Vazio = início + ${t.days} dias` : undefined}><Input id="p-due" name="due_on" type="date" defaultValue={v("due_on")} /></Field>
          <Field label="Status" htmlFor="p-status"><NativeSelect id="p-status" name="status" defaultValue={v("status") || "planejado"}>{Object.entries(PROJECT_STATUS).map(([k, x]) => <option key={k} value={k}>{x.l}</option>)}</NativeSelect></Field>
          <Field label="Cor" htmlFor="p-color"><NativeSelect id="p-color" name="color" defaultValue={v("color") || "primary"}><option value="primary">Padrão</option><option value="info">Azul</option><option value="success">Verde</option><option value="warning">Amarelo</option><option value="danger">Vermelho</option><option value="accent">Destaque</option></NativeSelect></Field>
        </div>
        <Field label="Descrição / objetivo" htmlFor="p-desc"><Textarea key={tpl + "x"} id="p-desc" name="description" rows={3} defaultValue={v("description") || t?.description || ""} /></Field>
        <div className="flex justify-end"><Button type="submit" loading={busy}>Salvar</Button></div>
      </form></DialogContent>}</Dialog>
  </>);
}
