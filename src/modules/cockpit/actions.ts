"use server";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { sync } from "@/lib/integrations/server";
import type { ActionResult } from "@/lib/actions";

/**
 * Atualiza os dados do Kommo a pedido do cockpit. Quem vê o atendimento pode pedir; o servidor
 * ignora pedidos repetidos (menos de 2 minutos desde a última sincronização).
 */
export async function refreshKommo(force = false): Promise<ActionResult<{ synced: boolean }>> {
  const s = await getSession();
  if (!can(s.permissions, "whatsapp") && !can(s.permissions, "central") && !can(s.permissions, "crm")) return { ok: false, error: "Sem permissão." };
  const a = createAdminClient();
  if (!a) return { ok: false, error: "Servidor sem SUPABASE_SERVICE_ROLE_KEY." };
  const { data: c } = await a.from("integration_connections").select("status, last_sync_at").eq("org_id", s.org.id).eq("provider", "kommo").maybeSingle();
  if (!c || !["conectada", "erro"].includes(c.status)) return { ok: false, error: "O Kommo não está conectado." };
  const last = c.last_sync_at ? Date.parse(c.last_sync_at) : 0;
  if (Date.now() - last < (force ? 30_000 : 120_000)) return { ok: true, data: { synced: false } };
  const r = await sync(a, s.org.id, "kommo", "manual", s.user.id);
  if (!r.ok) return { ok: false, error: r.error ?? "Falha ao atualizar o Kommo." };
  revalidatePath("/", "layout");
  return { ok: true, message: "Kommo atualizado.", data: { synced: true } };
}
