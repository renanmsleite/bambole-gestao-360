import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { ReferenceList } from "@/modules/configuracoes/ui/reference-list";

export const metadata: Metadata = { title: "Canais e marcas" };

export default async function ChannelsBrandsPage() {
  const s = await getSession();
  const supabase = await createClient();
  const [channels, brands] = await Promise.all([
    supabase.from("sales_channels").select("id, name, active").eq("org_id", s.org.id).order("sort_order"),
    supabase.from("brands").select("id, name, active").eq("org_id", s.org.id).order("name"),
  ]);
  const perms = { create: can(s.permissions, "configuracoes", "create"), edit: can(s.permissions, "configuracoes", "edit") };
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <ReferenceList table="sales_channels" title="Canais de venda" description="Origem de cada venda: loja, WhatsApp, Grupo VIP, Instagram, e-commerce." items={channels.data ?? []} {...perms} />
      <ReferenceList table="brands" title="Marcas" description="Usadas nos itens vendidos e no ranking de vendas por marca." items={brands.data ?? []} {...perms} />
    </div>
  );
}
