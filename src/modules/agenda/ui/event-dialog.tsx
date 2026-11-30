"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { EVENT_KINDS } from "@/lib/productivity";
import { deleteEvent, saveEvent } from "@/modules/agenda/actions";

export type EventInit = Partial<{ id: string; title: string; kind: string; date: string; start: string; end: string; location: string | null; description: string | null; visibility: string; attendees: string[]; remind_minutes: number | null; repeat: string; project_id: string | null }>;

export function EventDialogButton({ people, projects, init, trigger }: { people: { id: string; name: string }[]; projects: { id: string; name: string }[]; init?: EventInit; trigger?: React.ReactElement<{ onClick?: () => void }> }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [att, setAtt] = React.useState<string[]>(init?.attendees ?? []);
  const v = (k: keyof EventInit) => (init?.[k] === null || init?.[k] === undefined ? "" : String(init[k]));
  return (<>
    {trigger ? React.cloneElement(trigger, { onClick: () => setOpen(true) }) : <Button size="sm" onClick={() => setOpen(true)}><Plus />Novo compromisso</Button>}
    <Dialog open={open} onOpenChange={setOpen}>{open && <DialogContent title={init?.id ? "Editar compromisso" : "Novo compromisso"} className="max-w-2xl">
      <form className="grid gap-3 p-5" onSubmit={async (e) => {
        e.preventDefault(); const f: Record<string, unknown> = Object.fromEntries(new FormData(e.currentTarget)); f.attendees = att;
        setBusy(true); const r = await saveEvent(f, init?.id); setBusy(false);
        if (r.ok) { toast.success(r.message); setOpen(false); router.refresh(); } else toast.error(r.error);
      }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Título" htmlFor="e-title" className="sm:col-span-2"><Input id="e-title" name="title" defaultValue={v("title")} autoFocus /></Field>
          <Field label="Tipo" htmlFor="e-kind"><NativeSelect id="e-kind" name="kind" defaultValue={v("kind") || "compromisso"}>{EVENT_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
          <Field label="Data" htmlFor="e-date"><Input id="e-date" name="date" type="date" defaultValue={v("date")} /></Field>
          <Field label="Início (vazio = dia inteiro)" htmlFor="e-start"><Input id="e-start" name="start" type="time" defaultValue={v("start")} /></Field>
          <Field label="Término" htmlFor="e-end"><Input id="e-end" name="end" type="time" defaultValue={v("end")} /></Field>
          <Field label="Local" htmlFor="e-loc"><Input id="e-loc" name="location" defaultValue={v("location")} placeholder="Loja, vídeo-chamada…" /></Field>
          <Field label="Repetir" htmlFor="e-rep"><NativeSelect id="e-rep" name="repeat" defaultValue={v("repeat")}><option value="">Não se repete</option><option value="daily">Diariamente</option><option value="weekly">Semanalmente</option><option value="monthly">Mensalmente</option><option value="yearly">Anualmente</option></NativeSelect></Field>
          <Field label="Avisar antes" htmlFor="e-rem"><NativeSelect id="e-rem" name="remind_minutes" defaultValue={v("remind_minutes")}><option value="">Sem aviso</option><option value="15">15 minutos</option><option value="60">1 hora</option><option value="1440">1 dia</option><option value="2880">2 dias</option></NativeSelect></Field>
          <Field label="Visibilidade" htmlFor="e-vis"><NativeSelect id="e-vis" name="visibility" defaultValue={v("visibility") || "equipe"}><option value="equipe">Equipe</option><option value="privado">Privado (só eu e participantes)</option></NativeSelect></Field>
          <Field label="Projeto" htmlFor="e-proj"><NativeSelect id="e-proj" name="project_id" defaultValue={v("project_id")}><option value="">—</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</NativeSelect></Field>
        </div>
        <Field label="Participantes" htmlFor="e-att"><div id="e-att" className="flex flex-wrap gap-1">{people.map((p) => { const on = att.includes(p.id); return (
          <button type="button" key={p.id} onClick={() => setAtt(on ? att.filter((x) => x !== p.id) : [...att, p.id])} className={`rounded-full border px-2.5 py-0.5 text-[12px] ${on ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{p.name}</button>); })}</div></Field>
        <Field label="Descrição / pauta" htmlFor="e-desc"><Textarea id="e-desc" name="description" rows={3} defaultValue={v("description")} /></Field>
        <div className="flex justify-between">{init?.id ? <ConfirmAction danger title="Excluir compromisso?" description="Lembretes ligados a ele também são removidos." confirmLabel="Excluir"
          onConfirm={async () => { const r = await deleteEvent(init.id!); if (r.ok) { toast.success(r.message); setOpen(false); router.refresh(); } else toast.error(r.error); }} trigger={<Button type="button" variant="ghost">Excluir</Button>} /> : <span />}
          <Button type="submit" loading={busy}>Salvar</Button></div>
      </form></DialogContent>}</Dialog>
  </>);
}
