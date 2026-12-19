import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CalendarManager, SellersManager, TrafficManager } from "@/modules/comercial/ui/registries";

export const metadata: Metadata = { title: "Cadastros comerciais" };

export default async function CommercialRegistriesPage() {
  const s = await getSession();
  const supabase = await createClient();
  const [sellers, members, org, cal, traffic, channels] = await Promise.all([
    supabase.from("sellers").select("id, name, active, user_id, commission_pct").eq("org_id", s.org.id).order("active", { ascending: false }).order("name"),
    supabase.from("memberships").select("user_id, profiles:user_id(full_name, email)").eq("org_id", s.org.id).eq("is_api", false).eq("active", true),
    supabase.from("organizations").select("working_weekdays").eq("id", s.org.id).single(),
    supabase.from("business_calendar").select("id, day, is_open, description, unit_id").eq("org_id", s.org.id).order("day", { ascending: false }).limit(60),
    supabase.from("store_traffic").select("id, day, attendances, visitors, unit_id, channel_id, notes").eq("org_id", s.org.id).order("day", { ascending: false }).limit(30),
    supabase.from("sales_channels").select("id, name").eq("org_id", s.org.id).eq("active", true).order("sort_order"),
  ]);
  const mem = (members.data ?? []).map((m) => { const p = (Array.isArray(m.profiles) ? m.profiles[0] : m.profiles) as { full_name?: string; email?: string } | null; return { user_id: m.user_id, name: p?.full_name || p?.email || "Usuário" }; });
  const canEdit = can(s.permissions, "comercial", "edit");
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Card><CardHeader><div><CardTitle>Vendedores</CardTitle><CardDescription>Equipe de vendas, mesmo quem não acessa a plataforma. Usado em vendas, metas e desempenho.</CardDescription></div></CardHeader>
        <CardContent><SellersManager rows={(sellers.data ?? []).map((x) => ({ ...x, commission_pct: Number(x.commission_pct) }))} members={mem} canEdit={canEdit} /></CardContent></Card>
      <Card><CardHeader><div><CardTitle>Calendário de funcionamento</CardTitle><CardDescription>Metas diárias, ritmo e simulador usam os dias reais em que a loja abre.</CardDescription></div></CardHeader>
        <CardContent><CalendarManager weekdays={(org.data?.working_weekdays ?? [1, 2, 3, 4, 5, 6]) as number[]} days={cal.data ?? []} units={s.units}
          canEditWeekdays={can(s.permissions, "configuracoes", "edit")} canEdit={canEdit} /></CardContent></Card>
      <Card className="lg:col-span-2"><CardHeader><div><CardTitle>Fluxo de clientes</CardTitle><CardDescription>Número de atendimentos por dia. É a base da taxa de conversão (vendas ÷ atendimentos).</CardDescription></div></CardHeader>
        <CardContent><TrafficManager rows={traffic.data ?? []} units={s.units} channels={channels.data ?? []} currentUnitId={s.unitId ?? s.units[0]?.id ?? null}
          canCreate={can(s.permissions, "comercial", "create")} canDelete={can(s.permissions, "comercial", "delete")} /></CardContent></Card>
    </div>
  );
}
