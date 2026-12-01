"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, Eye, FileUp, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { createClient } from "@/lib/supabase/client";
import { blockedType, categoryForFolder, LIBRARY_CATEGORIES, MAX_LIBRARY_BYTES, safeName, sizeLabel, type PreviewKind } from "@/lib/library";
import { DEPARTMENTS } from "@/lib/productivity";
import type { ActionResult } from "@/lib/actions";
import * as A from "@/modules/biblioteca/actions";

type Opt = { id: string; name: string };
function useRun() {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const run = async <T,>(p: () => Promise<ActionResult<T>>) => {
    setBusy(true); const r = await p(); setBusy(false);
    if (r.ok) { if (r.message) toast.success(r.message); router.refresh(); } else toast.error(r.error);
    return r;
  };
  return { run, busy };
}

async function upload(orgId: string, fileId: string, file: File) {
  const path = `${orgId}/${fileId}/${Date.now()}-${safeName(file.name)}`;
  const up = await createClient().storage.from("library").upload(path, file, { contentType: file.type || undefined });
  if (up.error) throw new Error(up.error.message);
  return path;
}

/** Envio de um ou vários arquivos com os mesmos metadados (cada arquivo vira um item com a versão 1). */
export function UploadButton({ orgId, folders, folderId, brands, campaigns, people, me }: { orgId: string; folders: (Opt & { path: string })[]; folderId?: string; brands: Opt[]; campaigns: Opt[]; people: Opt[]; me: string }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false), [busy, setBusy] = React.useState(false), [files, setFiles] = React.useState<File[]>([]);
  const [folder, setFolder] = React.useState(folderId ?? folders[0]?.id ?? "");
  const [cat, setCat] = React.useState(() => categoryForFolder(folders.find((f) => f.id === folderId)?.name ?? ""));
  const [priv, setPriv] = React.useState(false);
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (!files.length) { toast.error("Escolha os arquivos."); return; }
    const bad = files.find((f) => blockedType(f.name) || f.size > MAX_LIBRARY_BYTES);
    if (bad) { toast.error(blockedType(bad.name) ? `Tipo não permitido: ${bad.name}` : `${bad.name} passa de 100 MB.`); return; }
    setBusy(true);
    let ok = 0;
    for (const f of files) {
      const meta = { folder_id: folder, title: files.length === 1 && fd.get("title") ? String(fd.get("title")) : f.name.replace(/\.[^.]+$/, "").slice(0, 160), description: fd.get("description"), category: cat,
        department: fd.get("department"), brand_id: fd.get("brand_id"), campaign_id: fd.get("campaign_id"), doc_date: fd.get("doc_date"), tags: fd.get("tags"), owner_id: fd.get("owner_id") || me,
        private: priv, allowed_users: fd.getAll("allowed_users") };
      const c = await A.createFile(meta as Record<string, unknown>);
      if (!c.ok || !c.data) { toast.error(`${f.name}: ${c.ok ? "falha" : c.error}`); continue; }
      try {
        const path = await upload(orgId, c.data.id, f);
        const r = await A.registerVersion({ fileId: c.data.id, path, fileName: f.name, mime: f.type, size: f.size, first: true });
        if (r.ok) ok++; else toast.error(`${f.name}: ${r.error}`);
      } catch (err) { await A.abandonFile(c.data.id); toast.error(`${f.name}: ${err instanceof Error ? err.message : "falha no envio"}`); }
    }
    setBusy(false);
    if (ok) { toast.success(`${ok} arquivo(s) enviado(s).`); setOpen(false); setFiles([]); router.refresh(); }
  };
  return (<>
    <Button size="sm" onClick={() => setOpen(true)} disabled={!folders.length}><FileUp className="size-4" /> Enviar arquivos</Button>
    <Dialog open={open} onOpenChange={setOpen}>{open && <DialogContent title="Enviar arquivos" description="Armazenamento privado. Quem pode ver segue as permissões da pasta (e do arquivo, se for privado)." className="max-w-2xl">
      <form className="grid gap-3 p-5" onSubmit={submit}>
        <Field label={`Arquivos (até 100 MB cada)${files.length ? ` — ${files.length} escolhido(s), ${sizeLabel(files.reduce((a, f) => a + f.size, 0))}` : ""}`} htmlFor="lib-f">
          <Input id="lib-f" type="file" multiple onChange={(e) => setFiles([...(e.target.files ?? [])])} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Pasta" htmlFor="lib-p"><NativeSelect id="lib-p" value={folder} onChange={(e) => { setFolder(e.target.value); setCat(categoryForFolder(folders.find((f) => f.id === e.target.value)?.name ?? "")); }}>
            {folders.map((f) => <option key={f.id} value={f.id}>{f.path}</option>)}</NativeSelect></Field>
          <Field label="Categoria" htmlFor="lib-c"><NativeSelect id="lib-c" value={cat} onChange={(e) => setCat(e.target.value)}>{Object.entries(LIBRARY_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></Field>
          {files.length <= 1 && <Field label="Título (opcional)" htmlFor="lib-t"><Input id="lib-t" name="title" placeholder="Padrão: nome do arquivo" /></Field>}
          <Field label="Departamento" htmlFor="lib-d"><NativeSelect id="lib-d" name="department" defaultValue=""><option value="">—</option>{DEPARTMENTS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></Field>
          <Field label="Marca" htmlFor="lib-b"><NativeSelect id="lib-b" name="brand_id" defaultValue=""><option value="">—</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</NativeSelect></Field>
          <Field label="Campanha" htmlFor="lib-cp"><NativeSelect id="lib-cp" name="campaign_id" defaultValue=""><option value="">—</option>{campaigns.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</NativeSelect></Field>
          <Field label="Data do documento" htmlFor="lib-dt"><Input id="lib-dt" name="doc_date" type="date" /></Field>
          <Field label="Responsável" htmlFor="lib-o"><NativeSelect id="lib-o" name="owner_id" defaultValue={me}>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</NativeSelect></Field>
          <Field label="Etiquetas (separadas por vírgula)" htmlFor="lib-tg"><Input id="lib-tg" name="tags" placeholder="natal, 2026, kyly" /></Field>
        </div>
        <Field label="Descrição" htmlFor="lib-ds"><Textarea id="lib-ds" name="description" rows={2} /></Field>
        <label className="flex items-start gap-2 text-sm"><Switch checked={priv} onCheckedChange={setPriv} aria-label="Arquivo privado" />
          <span>Arquivo privado<span className="block text-[12px] text-muted">Só o responsável, as pessoas escolhidas, proprietários e a gestão da Biblioteca veem — mesmo que a pasta seja da equipe.</span></span></label>
        {priv && <div className="max-h-32 overflow-y-auto rounded-md border border-border p-2 text-[13px]">{people.filter((p) => p.id !== me).map((p) => <label key={p.id} className="flex items-center gap-2"><input type="checkbox" name="allowed_users" value={p.id} />{p.name}</label>)}</div>}
        <div className="flex justify-end"><Button type="submit" loading={busy}>Enviar</Button></div>
      </form></DialogContent>}</Dialog>
  </>);
}

export function NewVersionButton({ orgId, fileId }: { orgId: string; fileId: string }) {
  const { run, busy } = useRun();
  const [open, setOpen] = React.useState(false), [file, setFile] = React.useState<File | null>(null), [note, setNote] = React.useState(""), [up, setUp] = React.useState(false);
  return (<>
    <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Nova versão</Button>
    <Dialog open={open} onOpenChange={setOpen}>{open && <DialogContent title="Enviar nova versão" description="As versões anteriores ficam guardadas e podem ser restauradas.">
      <div className="grid gap-3 p-5">
        <Field label="Arquivo" htmlFor="nv-f"><Input id="nv-f" type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
        <Field label="O que mudou" htmlFor="nv-n"><Input id="nv-n" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: preços atualizados" /></Field>
        <div className="flex justify-end"><Button loading={busy || up} disabled={!file} onClick={async () => {
          if (!file) return;
          if (blockedType(file.name) || file.size > MAX_LIBRARY_BYTES) { toast.error("Tipo não permitido ou acima de 100 MB."); return; }
          setUp(true);
          try { const path = await upload(orgId, fileId, file); setUp(false); const r = await run(() => A.registerVersion({ fileId, path, fileName: file.name, mime: file.type, size: file.size, note })); if (r.ok) setOpen(false); }
          catch (err) { setUp(false); toast.error(err instanceof Error ? err.message : "Falha no envio."); }
        }}>Enviar</Button></div>
      </div></DialogContent>}</Dialog>
  </>);
}

export function DownloadButton({ fileId, versionId, label }: { fileId: string; versionId?: string; label?: string }) {
  const [busy, setBusy] = React.useState(false);
  return <Button size="sm" variant={label ? "outline" : "ghost"} loading={busy} aria-label="Baixar" onClick={async () => {
    setBusy(true); const url = await A.fileUrl(fileId, { versionId, download: true }); setBusy(false);
    if (url) window.location.assign(url); else toast.error("Sem acesso a este arquivo.");
  }}><Download className="size-4" />{label}</Button>;
}

export function FilePreview({ fileId, kind, name }: { fileId: string; kind: PreviewKind; name: string }) {
  const [url, setUrl] = React.useState<string | null>(null), [text, setText] = React.useState<string | null>(null), [busy, setBusy] = React.useState(false);
  if (kind === "none") return <p className="rounded-md bg-surface-2 p-6 text-center text-[13px] text-muted">Sem pré-visualização para este tipo de arquivo. Use “Baixar”.</p>;
  if (!url) return <div className="grid place-items-center rounded-md bg-surface-2 p-8"><Button loading={busy} onClick={async () => {
    setBusy(true); const u = await A.fileUrl(fileId); setBusy(false);
    if (!u) { toast.error("Sem acesso."); return; }
    if (kind === "text") { const t = await fetch(u).then((r) => r.text()).catch(() => ""); setText(t.slice(0, 20000)); }
    setUrl(u);
  }}><Eye className="size-4" /> Pré-visualizar</Button><p className="mt-2 text-[11px] text-muted">O link é temporário (60 segundos) e a visualização fica no histórico.</p></div>;
  return (
    <div className="overflow-hidden rounded-md border border-border bg-surface-2">
      {/* eslint-disable-next-line @next/next/no-img-element -- URL assinada temporária */}
      {kind === "image" && <img src={url} alt={name} className="mx-auto max-h-[70vh] object-contain" />}
      {kind === "pdf" && <iframe src={url} title={name} className="h-[75vh] w-full" />}
      {kind === "video" && <video src={url} controls className="max-h-[70vh] w-full" />}
      {kind === "audio" && <audio src={url} controls className="w-full p-4" />}
      {kind === "text" && <pre className="max-h-[70vh] overflow-auto whitespace-pre-wrap p-4 text-[12px]">{text}</pre>}
    </div>
  );
}

const BY_ID = { restore: A.restoreVersion, deleteFolder: A.deleteFolder, deleteFile: A.deleteFile } as const;
export function IdAction({ action, id, label, confirm, danger }: { action: keyof typeof BY_ID; id: string; label: string; confirm?: string; danger?: boolean }) {
  const { run, busy } = useRun();
  const router = useRouter();
  const go = async () => { const r = await run(() => BY_ID[action](id)); if (r.ok && action === "deleteFile") router.push("/biblioteca"); };
  if (confirm) return <ConfirmAction danger={danger} title={label} description={confirm} confirmLabel="Confirmar" trigger={<Button size="sm" variant="ghost" aria-label={label}>{danger ? <Trash2 className="size-4" /> : label}</Button>} onConfirm={go} />;
  return <Button size="sm" variant="ghost" loading={busy} onClick={go}>{label}</Button>;
}
export function ArchiveButton({ id, archived }: { id: string; archived: boolean }) {
  const { run, busy } = useRun();
  return <Button size="sm" variant="outline" loading={busy} onClick={() => run(() => A.setArchived(id, !archived))}>{archived ? "Reativar" : "Arquivar"}</Button>;
}
export function SuggestedFolders() {
  const { run, busy } = useRun();
  return <Button size="sm" variant="outline" loading={busy} onClick={() => run(A.createSuggestedFolders)}>Criar estrutura sugerida</Button>;
}
