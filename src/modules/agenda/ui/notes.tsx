"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Pin, Users, Lock, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { formatDateTime } from "@/lib/format";
import { deleteNote, saveNote } from "@/modules/agenda/actions";

type Note = { id: string; title: string; content: string; shared: boolean; pinned: boolean; project_id: string | null; updated_at: string; created_by: string; mine: boolean; author: string };

export function NotesWorkspace({ notes, projects, initialId }: { notes: Note[]; projects: { id: string; name: string }[]; initialId?: string }) {
  const router = useRouter();
  const [sel, setSel] = React.useState<string | null>(initialId ?? notes[0]?.id ?? null);
  const [q, setQ] = React.useState("");
  const cur = notes.find((n) => n.id === sel) ?? null;
  const list = notes.filter((n) => !q || (n.title + " " + n.content).toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="grid gap-3 lg:grid-cols-[300px_1fr]">
      <div className="grid content-start gap-2">
        <div className="flex gap-2"><Input aria-label="Buscar anotações" className="h-8" placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} />
          <Button size="sm" onClick={async () => { const r = await saveNote({ title: "Nova anotação", content: "" }); if (r.ok) { setSel(r.data!.id); router.refresh(); } else toast.error(r.error); }}><Plus /></Button></div>
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface">{list.map((n) => (
          <li key={n.id}><button onClick={() => setSel(n.id)} className={`block w-full px-3 py-2 text-left ${sel === n.id ? "bg-surface-2" : "hover:bg-surface-2"}`}>
            <span className="flex items-center gap-1 text-[13px] font-medium">{n.pinned && <Pin className="size-3" />}{n.title}{n.shared ? <Users className="size-3 text-muted" /> : <Lock className="size-3 text-muted" />}</span>
            <span className="line-clamp-1 text-[11px] text-muted">{n.content.slice(0, 80) || "Vazia"} · {formatDateTime(n.updated_at)}</span></button></li>))}
          {list.length === 0 && <li className="px-3 py-6 text-center text-[12px] text-muted">Nenhuma anotação.</li>}</ul>
      </div>
      {cur ? <Editor key={cur.id} note={cur} projects={projects} onDeleted={() => setSel(null)} /> : <p className="py-10 text-center text-[13px] text-muted">Selecione ou crie uma anotação.</p>}
    </div>
  );
}

function Editor({ note, projects, onDeleted }: { note: Note; projects: { id: string; name: string }[]; onDeleted: () => void }) {
  const router = useRouter();
  const [title, setTitle] = React.useState(note.title);
  const [content, setContent] = React.useState(note.content);
  const [shared, setShared] = React.useState(note.shared);
  const [pinned, setPinned] = React.useState(note.pinned);
  const [project, setProject] = React.useState(note.project_id ?? "");
  const [state, setState] = React.useState<"salvo" | "editando" | "salvando">("salvo");
  const dirty = title !== note.title || content !== note.content || shared !== note.shared || pinned !== note.pinned || project !== (note.project_id ?? "");
  const save = React.useCallback(async () => {
    setState("salvando");
    const r = await saveNote({ title, content, shared, pinned, project_id: project || null }, note.id);
    setState(r.ok ? "salvo" : "editando"); if (!r.ok) toast.error(r.error); else router.refresh();
  }, [title, content, shared, pinned, project, note.id, router]);
  React.useEffect(() => { if (!dirty || !note.mine && !note.shared) return; const t = setTimeout(save, 1200); return () => clearTimeout(t); }, [dirty, save, note.mine, note.shared]);
  return (
    <div className="grid content-start gap-2 rounded-lg border border-border bg-surface p-3">
      <div className="flex flex-wrap items-center gap-3">
        <Input aria-label="Título" className="h-9 flex-1 text-[15px] font-medium" value={title} onChange={(e) => { setTitle(e.target.value); setState("editando"); }} />
        {note.mine && <label className="flex items-center gap-1 text-[12px]"><Switch checked={shared} onCheckedChange={(v) => { setShared(v); setState("editando"); }} aria-label="Compartilhar" />Equipe</label>}
        <label className="flex items-center gap-1 text-[12px]"><Switch checked={pinned} onCheckedChange={(v) => { setPinned(v); setState("editando"); }} aria-label="Fixar" />Fixar</label>
        <NativeSelect aria-label="Projeto" className="h-8 w-44" value={project} onChange={(e) => { setProject(e.target.value); setState("editando"); }}><option value="">Sem projeto</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</NativeSelect>
        {note.mine && <ConfirmAction danger title="Excluir anotação?" description="Não pode ser desfeito." confirmLabel="Excluir" onConfirm={async () => { const r = await deleteNote(note.id); if (r.ok) { onDeleted(); router.refresh(); } else toast.error(r.error); }}
          trigger={<Button size="sm" variant="ghost" aria-label="Excluir"><Trash2 /></Button>} />}
      </div>
      <Textarea aria-label="Conteúdo" rows={22} className="font-mono text-[13px]" value={content} onChange={(e) => { setContent(e.target.value); setState("editando"); }} placeholder="Escreva livremente. Use - para listas e [ ] para itens a fazer." />
      <p className="text-[11px] text-muted">{state === "salvando" ? "Salvando…" : state === "editando" ? "Alterações não salvas (salva sozinho em 1 s)" : "Salvo"} · {note.shared ? "visível para a equipe" : "só você vê"} · por {note.author}</p>
    </div>
  );
}
