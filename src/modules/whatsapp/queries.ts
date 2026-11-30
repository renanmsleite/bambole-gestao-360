import "server-only";
import { createClient } from "@/lib/supabase/server";

export type ConvRow = { id: string; customer_id: string | null; phone_digits: string | null; contact_name: string | null; origin: string; status: string; stage: string; assigned_user_id: string | null;
  interest: string | null; estimated_value: number | null; next_contact_on: string | null; last_inbound_at: string | null; last_outbound_at: string | null; last_message_at: string | null;
  last_preview: string | null; unread: number; created_at: string; lost_reason: string | null; labels: { id: string; name: string; color: string }[] };

/** Atendimentos visíveis (o RLS já restringe vendedoras aos próprios e aos não atribuídos). */
export async function loadConversations(orgId: string, opts: { q?: string; closed?: boolean } = {}): Promise<ConvRow[]> {
  const supabase = await createClient();
  let ids: string[] | null = null;
  const term = opts.q?.trim().replace(/[%,()]/g, "");
  if (term) {
    const { data } = await supabase.from("wa_messages").select("conversation_id").eq("org_id", orgId).ilike("body", `%${term}%`).limit(300);
    ids = [...new Set((data ?? []).map((m) => m.conversation_id))];
  }
  let q = supabase.from("wa_conversations").select("id, customer_id, phone_digits, contact_name, origin, status, stage, assigned_user_id, interest, estimated_value, next_contact_on, last_inbound_at, last_outbound_at, last_message_at, last_preview, unread, created_at, lost_reason, wa_conversation_labels(wa_labels(id, name, color))")
    .eq("org_id", orgId).order("last_message_at", { ascending: false, nullsFirst: false }).limit(400);
  q = opts.closed ? q.eq("status", "encerrado") : q.eq("status", "aberto");
  if (term) q = q.or(`contact_name.ilike.%${term}%,phone_digits.ilike.%${term.replace(/\D/g, "") || term}%,interest.ilike.%${term}%${ids?.length ? `,id.in.(${ids.join(",")})` : ""}`);
  const { data } = await q;
  return (data ?? []).map((c) => ({ ...c, labels: ((c.wa_conversation_labels ?? []) as unknown as { wa_labels: { id: string; name: string; color: string } | null }[]).map((x) => x.wa_labels).filter(Boolean) as ConvRow["labels"] })) as ConvRow[];
}

export async function loadAgents(orgId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("sellers").select("id, name, user_id, wa_available, active").eq("org_id", orgId).not("user_id", "is", null).order("name");
  return (data ?? []).filter((x) => x.active) as { id: string; name: string; user_id: string; wa_available: boolean; active: boolean }[];
}
