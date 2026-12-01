import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Lock } from "lucide-react";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime } from "@/lib/format";
import { LIBRARY_CATEGORIES, previewKind, sizeLabel } from "@/lib/library";
import { DEPARTMENT_LABEL } from "@/lib/productivity";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadPeople } from "@/modules/agenda/queries";
import { loadFolders } from "@/modules/biblioteca/queries";
import { fileFields } from "@/modules/biblioteca/fields";
import { ACTION_LABEL } from "@/modules/biblioteca/nav";
import { LibFormButton } from "@/modules/biblioteca/ui/form";
import { ArchiveButton, DownloadButton, FilePreview, IdAction, NewVersionButton } from "@/modules/biblioteca/ui/controls";

export const metadata: Metadata = { title: "Arquivo da Biblioteca" };

export default async function FilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getSession();
  const supabase = await createClient();
  const { data: f } = await supabase.from("library_files").select("*, brands(name), campaigns(name)").eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!f) notFound();
  const [versions, activity, folders, people, brands, campaigns] = await Promise.all([
    supabase.from("library_file_versions").select("id, version_no, file_name, mime_type, size_bytes, note, uploaded_by, created_at").eq("file_id", id).order("version_no", { ascending: false }),
    supabase.from("library_activity").select("id, action, actor_id, details, at").eq("file_id", id).order("at", { ascending: false }).limit(50),
    loadFolders(s.org.id), loadPeople(s.org.id),
    supabase.from("brands").select("id, name").eq("org_id", s.org.id).order("name"), supabase.from("campaigns").select("id, name").eq("org_id", s.org.id).order("starts_on", { ascending: false }).limit(100)]);
  const P = s.permissions, owner = f.owner_id === s.user.id;
  const canEdit = owner || can(P, "biblioteca", "edit"), canPrivacy = owner || can(P, "biblioteca.gestao", "edit");
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  const folder = folders.byId.get(f.folder_id);
  const cur = (versions.data ?? []).find((v) => v.id === f.current_version_id);
  const row = { ...f, tags: (f.tags as string[]).join(", ") };
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><Link href={folder ? `/biblioteca?pasta=${folder.id}` : "/biblioteca"} className="text-[12px] text-muted hover:underline">← {folder ? folders.path(folder) : "Biblioteca"}</Link>
          <h2 className="flex items-center gap-2 text-lg font-semibold">{f.private && <Lock className="size-4 text-warning" aria-label="privado" />}{f.title}{f.status === "arquivado" && <Badge variant="outline">arquivado</Badge>}</h2>
          <p className="text-[12px] text-muted">{LIBRARY_CATEGORIES[f.category]} · {f.file_name ?? "sem arquivo"} · {sizeLabel(f.size_bytes)} · versão {cur?.version_no ?? "—"}</p></div>
        <div className="flex flex-wrap gap-2">
          {f.file_name && <DownloadButton fileId={f.id} label=" Baixar" />}
          {canEdit && <NewVersionButton orgId={s.org.id} fileId={f.id} />}
          {canEdit && <LibFormButton action="fileMeta" title="Informações do arquivo" row={row as unknown as Record<string, unknown> & { id: string }}
            fields={fileFields({ folders: folders.withPath.map((x) => [x.id, x.path]), brands: (brands.data ?? []).map((b) => [b.id, b.name]), campaigns: (campaigns.data ?? []).map((c) => [c.id, c.name]), people: people.map((p) => [p.id, p.name]), canPrivacy })}
            trigger={<Button size="sm" variant="outline">Editar informações</Button>} />}
          {canEdit && <ArchiveButton id={f.id} archived={f.status === "arquivado"} />}
          {can(P, "biblioteca", "delete") && <IdAction action="deleteFile" id={f.id} label="Excluir arquivo" confirm="O arquivo e todas as versões serão apagados do armazenamento. O registro no histórico permanece." danger />}
        </div>
      </div>
      <div className="grid gap-3 lg:grid-cols-[1fr_320px]">
        <FilePreview fileId={f.id} kind={previewKind(f.mime_type, f.file_name)} name={f.title} />
        <div className="grid content-start gap-3">
          <Card><CardHeader><CardTitle>Informações</CardTitle></CardHeader>
            <CardContent className="grid gap-1 pt-2 text-[13px]">{[["Departamento", f.department ? DEPARTMENT_LABEL[f.department] : "—"], ["Marca", (f.brands as { name: string } | null)?.name ?? "—"], ["Campanha", (f.campaigns as { name: string } | null)?.name ?? "—"],
              ["Data", f.doc_date ? formatDate(f.doc_date) : "—"], ["Responsável", f.owner_id ? nameOf.get(f.owner_id) ?? "—" : "—"], ["Atualizado", formatDateTime(f.updated_at)]].map(([k, v]) => <div key={k} className="flex justify-between gap-2"><span className="text-muted">{k}</span><span className="text-right">{v}</span></div>)}
              {(f.tags as string[]).length > 0 && <div className="flex flex-wrap gap-1 pt-1">{(f.tags as string[]).map((t) => <Link key={t} href={`/biblioteca?tag=${encodeURIComponent(t)}`} className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px]">#{t}</Link>)}</div>}
              {f.description && <p className="pt-1 whitespace-pre-line">{f.description}</p>}</CardContent></Card>
          <Card><CardHeader><CardTitle>Quem pode ver</CardTitle></CardHeader>
            <CardContent className="grid gap-1 pt-2 text-[12px]">
              <span>{folder && folders.restrictedChain(folder) ? "Pasta restrita: só os perfis e pessoas liberados na pasta (e nas pastas acima), proprietários e gestão da Biblioteca." : "Pasta da equipe: todos com acesso à Biblioteca."}</span>
              {f.private && <span className="text-warning">Arquivo privado: além disso, só o responsável{(f.allowed_users as string[]).length ? `, ${(f.allowed_users as string[]).map((u) => nameOf.get(u) ?? "pessoa").join(", ")}` : ""}, proprietários e gestão.</span>}
              {f.google_drive_file_id && <span>Vinculado ao Google Drive.</span>}</CardContent></Card>
        </div>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Versões ({(versions.data ?? []).length})</CardTitle></CardHeader>
          <CardContent className="pt-0"><ul className="divide-y divide-border text-[13px]">{(versions.data ?? []).map((v) => (
            <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span><b>v{v.version_no}</b>{v.id === f.current_version_id && <Badge variant="success" className="ml-1">atual</Badge>} {v.file_name}
              <span className="block text-[11px] text-muted">{formatDateTime(v.created_at)} · {v.uploaded_by ? nameOf.get(v.uploaded_by) ?? "—" : "—"} · {sizeLabel(v.size_bytes)}{v.note ? ` · ${v.note}` : ""}</span></span>
              <span className="flex"><DownloadButton fileId={f.id} versionId={v.id} />{canEdit && v.id !== f.current_version_id && <IdAction action="restore" id={v.id} label="Tornar atual" />}</span></li>))}</ul></CardContent></Card>
        <Card><CardHeader><CardTitle>Histórico de alterações</CardTitle></CardHeader>
          <CardContent className="pt-0"><ul className="divide-y divide-border text-[12px]">{(activity.data ?? []).map((a) => {
            const d = a.details as Record<string, unknown>; return (
            <li key={a.id} className="py-1.5"><b>{a.actor_id ? nameOf.get(a.actor_id) ?? "Alguém" : "Sistema"}</b> {ACTION_LABEL[a.action] ?? a.action}{d.versao ? ` (v${d.versao})` : ""}{Array.isArray(d.campos) ? ` — ${(d.campos as string[]).join(", ")}` : ""}
              <span className="block text-muted">{formatDateTime(a.at)}{d.nota ? ` · ${d.nota}` : ""}</span></li>); })}</ul></CardContent></Card>
      </div>
    </div>
  );
}
