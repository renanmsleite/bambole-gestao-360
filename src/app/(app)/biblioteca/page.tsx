import type { Metadata } from "next";
import Link from "next/link";
import { Lock } from "lucide-react";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import { LIBRARY_CATEGORIES, sizeLabel } from "@/lib/library";
import { DEPARTMENTS, DEPARTMENT_LABEL } from "@/lib/productivity";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { loadPeople } from "@/modules/agenda/queries";
import { loadFolders } from "@/modules/biblioteca/queries";
import { folderFields } from "@/modules/biblioteca/fields";
import { LibFormButton } from "@/modules/biblioteca/ui/form";
import { DownloadButton, IdAction, SuggestedFolders, UploadButton } from "@/modules/biblioteca/ui/controls";

export const metadata: Metadata = { title: "Biblioteca" };
type SP = { pasta?: string; q?: string; categoria?: string; departamento?: string; marca?: string; campanha?: string; de?: string; ate?: string; tag?: string; resp?: string; arquivados?: string };
type F = { id: string; title: string; category: string; department: string | null; doc_date: string | null; tags: string[]; owner_id: string | null; private: boolean; status: string; file_name: string | null;
  mime_type: string | null; size_bytes: number | null; updated_at: string; folder_id: string; brands: { name: string } | null; campaigns: { name: string } | null; library_file_versions: { count: number }[] };

export default async function LibraryPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[%,()]/g, " ").trim();
  let q = supabase.from("library_files").select("id, title, category, department, doc_date, tags, owner_id, private, status, file_name, mime_type, size_bytes, updated_at, folder_id, brands(name), campaigns(name), library_file_versions!library_file_versions_file_id_fkey(count)")
    .eq("org_id", s.org.id).order("updated_at", { ascending: false }).limit(300);
  if (sp.pasta) q = q.eq("folder_id", sp.pasta);
  if (sp.q?.trim()) for (const w of norm(sp.q).split(/\s+/).filter(Boolean).slice(0, 5)) q = q.ilike("search_norm", `%${w}%`);
  if (sp.categoria && LIBRARY_CATEGORIES[sp.categoria]) q = q.eq("category", sp.categoria);
  if (sp.departamento && DEPARTMENT_LABEL[sp.departamento]) q = q.eq("department", sp.departamento);
  if (sp.marca && /^[0-9a-f-]{36}$/.test(sp.marca)) q = q.eq("brand_id", sp.marca);
  if (sp.campanha && /^[0-9a-f-]{36}$/.test(sp.campanha)) q = q.eq("campaign_id", sp.campanha);
  if (sp.resp && /^[0-9a-f-]{36}$/.test(sp.resp)) q = q.eq("owner_id", sp.resp);
  if (sp.de && /^\d{4}-\d{2}-\d{2}$/.test(sp.de)) q = q.gte("doc_date", sp.de);
  if (sp.ate && /^\d{4}-\d{2}-\d{2}$/.test(sp.ate)) q = q.lte("doc_date", sp.ate);
  if (sp.tag) q = q.contains("tags", [sp.tag.toLowerCase()]);
  if (sp.arquivados !== "1") q = q.eq("status", "ativo");
  const [folders, files, brands, campaigns, people] = await Promise.all([loadFolders(s.org.id), q,
    supabase.from("brands").select("id, name").eq("org_id", s.org.id).order("name"), supabase.from("campaigns").select("id, name").eq("org_id", s.org.id).order("starts_on", { ascending: false }).limit(100), loadPeople(s.org.id)]);
  const P = s.permissions, cur = sp.pasta ? folders.byId.get(sp.pasta) : undefined;
  const rows = (files.data ?? []) as unknown as F[];
  const subs = folders.rows.filter((f) => f.parent_id === (sp.pasta ?? null));
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  const canGestao = can(P, "biblioteca.gestao", "edit");
  const fFields = folderFields(folders.withPath.map((f) => [f.id, f.path]), people.map((p) => [p.id, p.name]), canGestao || !cur || cur.owner_id === s.user.id);
  const qs = (patch: Partial<SP>) => { const u = new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][]); return `?${u.toString()}`; };
  const crumbs: { id: string; name: string }[] = []; { let f = cur; let g = 0; while (f && g++ < 30) { crumbs.unshift({ id: f.id, name: f.name }); f = f.parent_id ? folders.byId.get(f.parent_id) : undefined; } }
  const tree = (parent: string | null, depth: number): React.ReactNode => folders.rows.filter((f) => f.parent_id === parent).map((f) => (
    <div key={f.id}><Link href={`?pasta=${f.id}`} className={`flex items-center gap-1 rounded px-2 py-1 text-[13px] hover:bg-surface-2 ${sp.pasta === f.id ? "bg-surface-2 font-medium" : ""}`} style={{ paddingLeft: 8 + depth * 14 }}>
      {f.restricted && <Lock className="size-3 text-warning" aria-label="restrita" />}{f.name}</Link>{depth < 4 && tree(f.id, depth + 1)}</div>));
  return (
    <div className="grid gap-3 lg:grid-cols-[230px_1fr]">
      <Card className="h-fit"><CardContent className="grid gap-1 p-2">
        <Link href="?" className={`rounded px-2 py-1 text-[13px] hover:bg-surface-2 ${!sp.pasta ? "bg-surface-2 font-medium" : ""}`}>Todos os arquivos</Link>
        {folders.rows.length === 0 ? <div className="grid gap-2 p-2 text-[12px] text-muted"><p>Nenhuma pasta.</p>{can(P, "biblioteca", "create") && <SuggestedFolders />}</div> : tree(null, 0)}
      </CardContent></Card>
      <div className="grid content-start gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <nav className="flex flex-wrap items-center gap-1 text-[13px]" aria-label="Caminho"><Link href="?" className="text-muted hover:underline">Biblioteca</Link>
            {crumbs.map((c) => <span key={c.id} className="flex items-center gap-1"><span className="text-muted">/</span><Link href={`?pasta=${c.id}`} className="hover:underline">{c.name}</Link></span>)}
            {cur && folders.restrictedChain(cur) && <Badge variant="warning" className="ml-1">restrita</Badge>}</nav>
          <div className="flex flex-wrap gap-2">
            {can(P, "biblioteca", "create") && <LibFormButton action="folder" title="Nova pasta" fields={fFields} defaults={{ parent_id: sp.pasta ?? "" }} trigger={<Button size="sm" variant="outline">Nova pasta</Button>} />}
            {cur && (can(P, "biblioteca", "edit") || cur.owner_id === s.user.id) && <LibFormButton action="folder" title="Pasta e permissões" fields={fFields} row={cur as unknown as Record<string, unknown> & { id: string }} trigger={<Button size="sm" variant="ghost">Editar pasta</Button>} />}
            {cur && can(P, "biblioteca", "delete") && <IdAction action="deleteFolder" id={cur.id} label="Excluir pasta" confirm="A pasta precisa estar vazia." danger />}
            {can(P, "biblioteca", "create") && <UploadButton orgId={s.org.id} folders={folders.withPath.map((f) => ({ id: f.id, name: f.name, path: f.path }))} folderId={sp.pasta} brands={brands.data ?? []} campaigns={campaigns.data ?? []} people={people} me={s.user.id} />}
          </div>
        </div>
        {cur?.restricted && <p className="text-[12px] text-muted">Acesso: proprietários, gestão da Biblioteca, quem criou a pasta{cur.allowed_roles.length ? `, perfis ${cur.allowed_roles.join(", ")}` : ""}{cur.allowed_users.length ? `, ${cur.allowed_users.map((u) => nameOf.get(u) ?? "pessoa").join(", ")}` : ""}.</p>}
        <form className="flex flex-wrap items-end gap-2 text-[12px]">
          {sp.pasta && <input type="hidden" name="pasta" value={sp.pasta} />}
          <input name="q" defaultValue={sp.q} placeholder="Pesquisar título, descrição, etiqueta ou nome do arquivo" aria-label="Pesquisar" className="h-8 w-72 rounded-md border border-border bg-surface px-2 text-[13px]" />
          <select name="categoria" defaultValue={sp.categoria ?? ""} aria-label="Categoria" className="h-8 rounded-md border border-border bg-surface px-1"><option value="">Categoria</option>{Object.entries(LIBRARY_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <select name="departamento" defaultValue={sp.departamento ?? ""} aria-label="Departamento" className="h-8 rounded-md border border-border bg-surface px-1"><option value="">Departamento</option>{DEPARTMENTS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <select name="marca" defaultValue={sp.marca ?? ""} aria-label="Marca" className="h-8 rounded-md border border-border bg-surface px-1"><option value="">Marca</option>{(brands.data ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          <select name="campanha" defaultValue={sp.campanha ?? ""} aria-label="Campanha" className="h-8 max-w-40 rounded-md border border-border bg-surface px-1"><option value="">Campanha</option>{(campaigns.data ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          <select name="resp" defaultValue={sp.resp ?? ""} aria-label="Responsável" className="h-8 rounded-md border border-border bg-surface px-1"><option value="">Responsável</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <label className="grid gap-0.5">De<input type="date" name="de" defaultValue={sp.de} className="h-8 rounded-md border border-border bg-surface px-1" /></label>
          <label className="grid gap-0.5">Até<input type="date" name="ate" defaultValue={sp.ate} className="h-8 rounded-md border border-border bg-surface px-1" /></label>
          <input name="tag" defaultValue={sp.tag} placeholder="etiqueta" aria-label="Etiqueta" className="h-8 w-24 rounded-md border border-border bg-surface px-2" />
          <label className="flex h-8 items-center gap-1"><input type="checkbox" name="arquivados" value="1" defaultChecked={sp.arquivados === "1"} /> arquivados</label>
          <Button size="sm" variant="outline" type="submit">Filtrar</Button>{Object.keys(sp).some((k) => k !== "pasta") && <Link href={sp.pasta ? `?pasta=${sp.pasta}` : "?"} className="underline">limpar</Link>}
        </form>
        {subs.length > 0 && !sp.q && <div className="flex flex-wrap gap-2">{subs.map((f) => <Link key={f.id} href={`?pasta=${f.id}`} className="flex items-center gap-1 rounded-md border border-border px-3 py-2 text-[13px] hover:bg-surface-2">
          {folders.restrictedChain(f) && <Lock className="size-3 text-warning" />}📁 {f.name}</Link>)}</div>}
        {rows.length === 0 ? <EmptyState title="Nenhum arquivo" description={folders.rows.length ? "Envie arquivos ou ajuste os filtros." : "Crie a estrutura sugerida de pastas e comece a organizar os materiais."} /> : (
          <Card><CardContent className="overflow-x-auto p-0"><table className="w-full text-[13px]"><thead className="border-b border-border text-left text-[12px] text-muted"><tr>
            <th className="px-3 py-2">Arquivo</th><th className="px-3 py-2">Categoria</th>{!sp.pasta && <th className="px-3 py-2">Pasta</th>}<th className="px-3 py-2">Marca / campanha</th><th className="px-3 py-2">Data</th><th className="px-3 py-2">Responsável</th><th className="px-3 py-2">Versões</th><th /></tr></thead>
            <tbody className="divide-y divide-border">{rows.map((f) => (
              <tr key={f.id} className={`hover:bg-surface-2/50 ${f.status === "arquivado" ? "opacity-60" : ""}`}>
                <td className="px-3 py-2"><Link href={`/biblioteca/arquivo/${f.id}`} className="font-medium hover:underline">{f.private && <Lock className="mr-1 inline size-3 text-warning" aria-label="privado" />}{f.title}</Link>
                  <span className="block text-[11px] text-muted">{f.file_name ?? "sem arquivo"} · {sizeLabel(f.size_bytes)}{f.tags.length ? ` · ${f.tags.map((t) => `#${t}`).join(" ")}` : ""}</span></td>
                <td className="px-3 py-2 text-[12px]">{LIBRARY_CATEGORIES[f.category]}</td>
                {!sp.pasta && <td className="px-3 py-2 text-[12px]"><Link href={qs({ pasta: f.folder_id })} className="hover:underline">{folders.byId.get(f.folder_id) ? folders.path(folders.byId.get(f.folder_id)!) : "—"}</Link></td>}
                <td className="px-3 py-2 text-[12px]">{[f.brands?.name, f.campaigns?.name].filter(Boolean).join(" · ") || "—"}</td>
                <td className="px-3 py-2 text-[12px]">{f.doc_date ? formatDate(f.doc_date) : formatDate(f.updated_at)}</td><td className="px-3 py-2 text-[12px]">{f.owner_id ? nameOf.get(f.owner_id) ?? "—" : "—"}</td>
                <td className="px-3 py-2 tabular">{f.library_file_versions[0]?.count ?? 0}</td><td className="px-3 py-2 text-right">{f.file_name && <DownloadButton fileId={f.id} />}</td></tr>))}</tbody></table></CardContent></Card>)}
        <p className="text-[11px] text-muted">Os arquivos ficam num armazenamento privado. Cada leitura é conferida pelo banco, arquivo a arquivo, seguindo as permissões da pasta (herdadas pelas subpastas) e a privacidade do arquivo; os links de download duram 60 segundos e ficam no histórico.</p>
      </div>
    </div>
  );
}
