import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can, ACTIONS, type PermAction } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { publicEnv } from "@/lib/env";
import { EmptyState } from "@/components/ui/empty-state";
import { ApiKeysManager, type KeyRow, type RequestRow } from "@/modules/integracoes/ui/api-keys-manager";

export const metadata: Metadata = { title: "IAs e API" };
export const dynamic = "force-dynamic";

type Perms = Record<string, Partial<Record<PermAction, boolean>>>;
const HIDDEN = new Set(["configuracoes.usuarios", "integracoes"]); // nunca concedidas a IAs

export default async function ApiKeysPage() {
  const s = await getSession();
  if (!can(s.permissions, "integracoes")) return <EmptyState title="Sem acesso a IAs e API" />;
  const supabase = await createClient();
  const [{ data: keys }, { data: reqs }, { data: catalog }] = await Promise.all([
    supabase.from("api_keys").select("id, name, client, key_prefix, created_at, expires_at, last_used_at, request_count, revoked_at, membership_id, created_by")
      .eq("org_id", s.org.id).order("revoked_at", { ascending: false, nullsFirst: true }).order("created_at", { ascending: false }),
    supabase.from("api_key_requests").select("id, key_id, at, channel, method, target, status, duration_ms").eq("org_id", s.org.id).order("at", { ascending: false }).limit(100),
    supabase.from("permission_catalog").select("key, label, description").order("sort_order"),
  ]);

  // Permissões das chaves: lidas pelo servidor (a página já exige a permissão de integrações).
  const admin = createAdminClient();
  const memberIds = (keys ?? []).map((k) => k.membership_id).filter(Boolean) as string[];
  const creators = [...new Set((keys ?? []).map((k) => k.created_by).filter(Boolean))] as string[];
  const [{ data: mp }, { data: people }] = await Promise.all([
    admin && memberIds.length ? admin.from("member_permissions").select("membership_id, permission_key, can_view, can_create, can_edit, can_delete, can_export").in("membership_id", memberIds) : Promise.resolve({ data: [] }),
    creators.length ? supabase.from("profiles").select("id, full_name, email").in("id", creators) : Promise.resolve({ data: [] }),
  ]);

  const permsOf = (mid: string | null): Perms => {
    const out: Perms = {};
    for (const r of (mp ?? []) as Record<string, unknown>[]) {
      if (r.membership_id !== mid) continue;
      out[r.permission_key as string] = Object.fromEntries(ACTIONS.map((a) => [a, Boolean(r[`can_${a}`])]));
    }
    return out;
  };
  const nameOf = new Map(((people ?? []) as { id: string; full_name: string | null; email: string | null }[]).map((p) => [p.id, p.full_name || p.email || "Usuário"]));
  const rows: KeyRow[] = (keys ?? []).map((k) => ({
    id: k.id, name: k.name, client: k.client, key_prefix: k.key_prefix, created_at: k.created_at, expires_at: k.expires_at,
    last_used_at: k.last_used_at, request_count: Number(k.request_count ?? 0), revoked_at: k.revoked_at,
    created_by_name: (k.created_by && nameOf.get(k.created_by)) || "—", perms: permsOf(k.membership_id),
  }));
  const keyName = new Map(rows.map((k) => [k.id, k.name]));
  const requests: RequestRow[] = (reqs ?? []).map((r) => ({ ...r, key_name: keyName.get(r.key_id) ?? "—" }));
  const mine: Perms = Object.fromEntries(Object.entries(s.permissions).filter(([k]) => !HIDDEN.has(k)));

  return <ApiKeysManager keys={rows} requests={requests} catalog={(catalog ?? []).filter((c) => !HIDDEN.has(c.key))} mine={mine}
    siteUrl={publicEnv.siteUrl} canEdit={can(s.permissions, "integracoes", "edit")} />;
}
