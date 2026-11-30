import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { loadAgents, loadConversations } from "@/modules/whatsapp/queries";
import { Inbox } from "@/modules/whatsapp/ui/inbox";

export const metadata: Metadata = { title: "Caixa de entrada" };

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ f?: string; etapa?: string; q?: string; etiqueta?: string; encerrados?: string }> }) {
  const sp = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  const [rows, agents, labels, customers] = await Promise.all([loadConversations(s.org.id, { q: sp.q, closed: Boolean(sp.encerrados) }), loadAgents(s.org.id),
    supabase.from("wa_labels").select("id, name").eq("org_id", s.org.id).order("name"),
    can(s.permissions, "crm") ? supabase.from("customers").select("id, name").eq("org_id", s.org.id).is("anonymized_at", null).order("name").limit(3000) : Promise.resolve({ data: [] })]);
  return <Inbox rows={rows} agents={agents} labels={labels.data ?? []} customers={customers.data ?? []} me={s.user.id} canCreate={can(s.permissions, "whatsapp", "create")} initial={sp} />;
}
