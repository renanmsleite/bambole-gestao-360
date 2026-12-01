"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { fromDbError, fromZod, type ActionResult } from "@/lib/actions";
import { LIBRARY_CATEGORIES, SUGGESTED_FOLDERS } from "@/lib/library";

const done = <T,>(m: string, data?: T): ActionResult<T> => { revalidatePath("/biblioteca", "layout"); return { ok: true, message: m, data }; };
const txt = (max = 500) => z.string().trim().max(max).optional().transform((v) => v || null);
const uuidOpt = z.union([z.literal(""), z.uuid()]).optional().transform((v) => v || null);
const date = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")]).optional().transform((v) => v || null);
const bool = z.union([z.boolean(), z.literal("on"), z.literal("true"), z.literal("false"), z.literal("")]).optional().transform((v) => v === true || v === "on" || v === "true");
const uuids = z.union([z.string(), z.array(z.string())]).optional().transform((v) => (Array.isArray(v) ? v : v ? [v] : []).filter((x) => /^[0-9a-f-]{36}$/i.test(x)));
const DEPTS = ["diretoria", "financeiro", "comercial", "compras", "estoque", "marketing", "crm", "ecommerce", "equipe", "administrativo", "geral"] as const;
const dept = z.union([z.literal(""), z.enum(DEPTS)]).optional().transform((v) => v || null);
const ROLES = ["administrador", "financeiro", "marketing", "vendedor", "colaborador"] as const;

async function ctx() { const s = await getSession(); return { s, supabase: await createClient() }; }

const folderSchema = z.object({ name: z.string().trim().min(1, "Informe o nome.").max(80), parent_id: uuidOpt, department: dept, restricted: bool,
  allowed_roles: z.union([z.string(), z.array(z.string())]).optional().transform((v) => (Array.isArray(v) ? v : v ? [v] : []).filter((r): r is (typeof ROLES)[number] => (ROLES as readonly string[]).includes(r))),
  allowed_users: uuids });
export async function saveFolder(input: Record<string, unknown>, id?: string): Promise<ActionResult<{ id: string }>> {
  const p = folderSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  const { s, supabase } = await ctx();
  const row = { ...p.data, allowed_roles: p.data.restricted ? p.data.allowed_roles : [], allowed_users: p.data.restricted ? p.data.allowed_users : [] };
  const { data, error } = id ? await supabase.from("library_folders").update(row).eq("id", id).select("id").single()
    : await supabase.from("library_folders").insert({ ...row, org_id: s.org.id }).select("id").single();
  if (error) return fromDbError(error);
  return done("Pasta salva.", { id: data.id as string });
}
export async function deleteFolder(id: string): Promise<ActionResult> {
  const { supabase } = await ctx();
  const [{ count: files }, { count: subs }] = await Promise.all([
    supabase.from("library_files").select("id", { count: "exact", head: true }).eq("folder_id", id),
    supabase.from("library_folders").select("id", { count: "exact", head: true }).eq("parent_id", id)]);
  if (files || subs) return { ok: false, error: "Esvazie a pasta antes de excluir (mova ou exclua arquivos e subpastas)." };
  const { error, count } = await supabase.from("library_folders").delete({ count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão." };
  return done("Pasta excluída.");
}
export async function createSuggestedFolders(): Promise<ActionResult> {
  const { s, supabase } = await ctx();
  const { data: existing } = await supabase.from("library_folders").select("id, name, parent_id").eq("org_id", s.org.id);
  const find = (name: string, parent: string | null) => (existing ?? []).find((f) => f.name.toLowerCase() === name.toLowerCase() && f.parent_id === parent)?.id;
  let n = 0;
  for (const top of SUGGESTED_FOLDERS) {
    let pid = find(top.name, null);
    if (!pid) {
      const { data, error } = await supabase.from("library_folders").insert({ org_id: s.org.id, name: top.name, department: top.department, restricted: !!top.roles, allowed_roles: top.roles ?? [] }).select("id").single();
      if (error) return fromDbError(error);
      pid = data.id; n++;
    }
    for (const sub of top.children) {
      if (find(sub.name, pid!)) continue;
      const { error } = await supabase.from("library_folders").insert({ org_id: s.org.id, parent_id: pid, name: sub.name, department: top.department, restricted: !!sub.roles, allowed_roles: sub.roles ?? [] });
      if (error) return fromDbError(error);
      n++;
    }
  }
  return done(n ? `${n} pasta(s) criada(s). Contratos e notas fiscais ficam restritos a proprietários, administradores e financeiro.` : "A estrutura sugerida já existe.");
}

const fileSchema = z.object({
  folder_id: z.uuid("Escolha a pasta."), title: z.string().trim().min(1, "Informe o título.").max(160), description: txt(2000),
  category: z.enum(Object.keys(LIBRARY_CATEGORIES) as [string, ...string[]]), department: dept, brand_id: uuidOpt, campaign_id: uuidOpt, doc_date: date,
  tags: z.union([z.string(), z.array(z.string())]).optional().transform((v) => (Array.isArray(v) ? v : (v ?? "").split(/[,\n]/)).map((t) => t.trim()).filter(Boolean).slice(0, 20)),
  owner_id: uuidOpt, private: bool, allowed_users: uuids,
});
export async function createFile(input: Record<string, unknown>): Promise<ActionResult<{ id: string }>> {
  const p = fileSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  const { s, supabase } = await ctx();
  const { data, error } = await supabase.from("library_files").insert({ ...p.data, owner_id: p.data.owner_id ?? s.user.id, org_id: s.org.id }).select("id").single();
  if (error) return fromDbError(error);
  return { ok: true, message: "", data: { id: data.id as string } };
}
export async function saveFileMeta(input: Record<string, unknown>, id?: string): Promise<ActionResult<{ id: string }>> {
  const p = fileSchema.safeParse(input); if (!p.success) return fromZod(p.error);
  if (!id) return { ok: false, error: "Arquivo inválido." };
  const { supabase } = await ctx();
  const { private: priv, allowed_users, owner_id, ...rest } = p.data;
  // Privacidade e responsável só mudam quando o formulário traz esses campos (quem não pode alterá-los não os recebe).
  const row = { ...rest, ...("private" in input ? { private: priv, allowed_users } : {}), ...(owner_id && "owner_id" in input ? { owner_id } : {}) };
  const { error, count } = await supabase.from("library_files").update(row, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão para editar este arquivo." };
  return done("Informações salvas.", { id });
}
/** Registra a versão depois do envio ao armazenamento. Se for a primeira e falhar, o arquivo vazio é removido. */
export async function registerVersion(input: { fileId: string; path: string; fileName: string; mime?: string; size: number; note?: string; first?: boolean }): Promise<ActionResult<{ id: string }>> {
  const { s, supabase } = await ctx();
  if (!input.path.startsWith(`${s.org.id}/${input.fileId}/`)) return { ok: false, error: "Caminho inválido." };
  const { data, error } = await supabase.from("library_file_versions").insert({ org_id: s.org.id, file_id: input.fileId, storage_path: input.path, file_name: input.fileName.slice(0, 200),
    mime_type: input.mime?.slice(0, 120) || null, size_bytes: input.size, note: input.note?.slice(0, 300) || null }).select("id").single();
  if (error) {
    await supabase.storage.from("library").remove([input.path]);
    if (input.first) await supabase.from("library_files").delete().eq("id", input.fileId);
    return fromDbError(error);
  }
  return done(input.first ? "Arquivo enviado." : "Nova versão enviada.", { id: data.id as string });
}
export async function abandonFile(fileId: string): Promise<void> {
  const { supabase } = await ctx();
  const { count } = await supabase.from("library_file_versions").select("id", { count: "exact", head: true }).eq("file_id", fileId);
  if (!count) await supabase.from("library_files").delete().eq("id", fileId);
}
export async function setArchived(id: string, archived: boolean): Promise<ActionResult> {
  const { supabase } = await ctx();
  const { error, count } = await supabase.from("library_files").update({ status: archived ? "arquivado" : "ativo" }, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão." };
  return done(archived ? "Arquivo arquivado." : "Arquivo reativado.");
}
export async function deleteFile(id: string): Promise<ActionResult> {
  const { supabase } = await ctx();
  const { data: vers } = await supabase.from("library_file_versions").select("storage_path").eq("file_id", id);
  const { error, count } = await supabase.from("library_files").delete({ count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão para excluir." };
  if (vers?.length) await supabase.storage.from("library").remove(vers.map((v) => v.storage_path));
  return done("Arquivo e todas as versões excluídos.");
}
export async function restoreVersion(versionId: string): Promise<ActionResult> {
  const { supabase } = await ctx();
  const { error } = await supabase.rpc("library_restore_version", { p_version: versionId });
  if (error) return fromDbError(error);
  return done("Versão restaurada como atual.");
}
/** Link temporário (60 s). A leitura é autorizada pela política do armazenamento e o acesso fica no histórico. */
export async function fileUrl(fileId: string, opts: { versionId?: string; download?: boolean } = {}): Promise<string | null> {
  const { supabase } = await ctx();
  const q = supabase.from("library_file_versions").select("storage_path, file_name").eq("file_id", fileId);
  const { data: v } = opts.versionId ? await q.eq("id", opts.versionId).maybeSingle()
    : await supabase.from("library_files").select("library_file_versions!library_files_current_version_fk(storage_path, file_name)").eq("id", fileId).maybeSingle()
        .then((r) => ({ data: (r.data?.library_file_versions as unknown as { storage_path: string; file_name: string } | null) ?? null }));
  if (!v) return null;
  const { data } = await supabase.storage.from("library").createSignedUrl(v.storage_path, 60, opts.download ? { download: v.file_name } : undefined);
  if (!data?.signedUrl) return null;
  await supabase.rpc("library_log", { p_file: fileId, p_action: opts.download ? "baixado" : "visualizado" });
  return data.signedUrl;
}
