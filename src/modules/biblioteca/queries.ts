import "server-only";
import { createClient } from "@/lib/supabase/server";

export type Folder = { id: string; name: string; parent_id: string | null; department: string | null; restricted: boolean; allowed_roles: string[]; allowed_users: string[]; owner_id: string | null; google_drive_folder_id: string | null };
export async function loadFolders(orgId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("library_folders").select("id, name, parent_id, department, restricted, allowed_roles, allowed_users, owner_id, google_drive_folder_id").eq("org_id", orgId).order("name");
  const rows = (data ?? []) as Folder[];
  const byId = new Map(rows.map((f) => [f.id, f]));
  const path = (f: Folder): string => { const parts = [f.name]; let p = f.parent_id ? byId.get(f.parent_id) : undefined; let guard = 0; while (p && guard++ < 30) { parts.unshift(p.name); p = p.parent_id ? byId.get(p.parent_id) : undefined; } return parts.join(" / "); };
  /** Restrita direta ou herdada de alguma pasta acima. */
  const restrictedChain = (f: Folder): boolean => { let p: Folder | undefined = f; let guard = 0; while (p && guard++ < 30) { if (p.restricted) return true; p = p.parent_id ? byId.get(p.parent_id) : undefined; } return false; };
  return { rows, byId, path, restrictedChain, withPath: rows.map((f) => ({ ...f, path: path(f) })).sort((a, b) => a.path.localeCompare(b.path, "pt-BR")) };
}
