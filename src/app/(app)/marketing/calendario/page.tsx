import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { localToISO } from "@/lib/schemas";
import { todayISO } from "@/lib/format";
import { datesInRange } from "@/lib/marketing/calendar";
import { CHANNELS } from "@/lib/marketing/formats";
import { Card, CardContent } from "@/components/ui/card";
import { SectionTitle } from "@/modules/central/kpi";
import { loadMkOptions, opts } from "@/modules/marketing/queries";
import { MonthGrid, type GridEvent } from "@/modules/marketing/ui/month-grid";
import { EditorialList, type PostRow } from "@/modules/marketing/ui/editorial";

export const metadata: Metadata = { title: "Calendário editorial" };
const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;

export default async function EditorialPage({ searchParams }: { searchParams: Promise<{ mes?: string; novo?: string }> }) {
  const s = await getSession();
  const { mes, novo } = await searchParams;
  const today = todayISO();
  const month = /^\d{4}-\d{2}$/.test(mes ?? "") ? mes! : today.slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const first = `${month}-01`, last = new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10);
  const next = new Date(Date.UTC(y!, m!, 1)).toISOString().slice(0, 10);
  const shift = (k: number) => new Date(Date.UTC(y!, m! - 1 + k, 1)).toISOString().slice(0, 7);
  const supabase = await createClient();
  const [posts, vip, o, pieces, org] = await Promise.all([
    supabase.from("editorial_posts").select("id, title, scheduled_at, channel, format, status, caption, responsible_name, campaign_id, piece_id, notes, published_url, campaigns(name)")
      .eq("org_id", s.org.id).gte("scheduled_at", localToISO(first, "00:00")).lt("scheduled_at", localToISO(next, "00:00")).order("scheduled_at"),
    supabase.from("vip_messages").select("id, title, planned_at, status").eq("org_id", s.org.id).gte("planned_at", localToISO(first, "00:00")).lt("planned_at", localToISO(next, "00:00")),
    loadMkOptions(s.org.id),
    supabase.from("creative_pieces").select("id, title").eq("org_id", s.org.id).eq("status", "aprovado").order("created_at", { ascending: false }).limit(200),
    supabase.from("organizations").select("store_anniversary").eq("id", s.org.id).single(),
  ]);
  const rows: PostRow[] = (posts.data ?? []).map((p) => ({ ...p, campaign: one(p.campaigns as unknown as { name: string })?.name ?? null }));
  const local = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const events: GridEvent[] = [
    ...rows.filter((p) => p.status !== "cancelado").map((p) => ({ date: local(p.scheduled_at), label: p.title, tone: (p.status === "publicado" ? 4 : p.status === "aprovado" ? 1 : 3) as GridEvent["tone"], meta: CHANNELS[p.channel as keyof typeof CHANNELS] })),
    ...(vip.data ?? []).filter((v) => v.status !== "cancelado").map((v) => ({ date: local(v.planned_at), label: `VIP: ${v.title}`, tone: 2 as const, href: "/marketing/grupo-vip" })),
    ...datesInRange(first, last, org.data?.store_anniversary).filter((d) => d.date >= first && d.date <= last).map((d) => ({ date: d.date, label: d.name, tone: 5 as const, meta: "data comercial" })),
  ];
  return (
    <div>
      <Card><CardContent className="pt-5">
        <MonthGrid month={month} events={events} today={today} prevHref={`?mes=${shift(-1)}`} nextHref={`?mes=${shift(1)}`}
          legend={[{ tone: 3, label: "Em produção/aprovação" }, { tone: 1, label: "Aprovado" }, { tone: 4, label: "Publicado" }, { tone: 2, label: "Grupo VIP" }, { tone: 5, label: "Data comercial" }]}
          onDayAction={can(s.permissions, "marketing", "create") ? { label: "Planejar neste dia", href: (d) => `?mes=${month}&novo=${d}` } : undefined} />
      </CardContent></Card>
      <SectionTitle>Conteúdos do mês</SectionTitle>
      <EditorialList key={novo ?? "x"} rows={rows} campaigns={opts(o.campaigns)} pieces={opts(pieces.data ?? [])} presetDate={novo}
        canEdit={can(s.permissions, "marketing", "edit")} canApprove={can(s.permissions, "marketing.aprovacao", "edit")} canCreate={can(s.permissions, "marketing", "create")} />
      <p className="mt-2 text-[12px] text-subtle">A plataforma não publica nas redes. O fluxo é ideia → produção → aprovação → aprovado → publicado (marcado manualmente com o link).</p>
    </div>
  );
}
