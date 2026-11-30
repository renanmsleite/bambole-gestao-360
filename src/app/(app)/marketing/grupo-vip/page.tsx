import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { localToISO } from "@/lib/schemas";
import { formatBRL, formatDate, formatNumber, todayISO } from "@/lib/format";
import { VIP_ACQUISITION, vipSuggestions } from "@/lib/marketing/vip";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Kpi, SectionTitle } from "@/modules/central/kpi";
import { loadMkOptions, opts } from "@/modules/marketing/queries";
import { MonthGrid, type GridEvent } from "@/modules/marketing/ui/month-grid";
import { SnapshotButton, VipMessages, type VipRow } from "@/modules/marketing/ui/vip";

export const metadata: Metadata = { title: "Grupo VIP" };
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export default async function VipPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const s = await getSession();
  const { mes } = await searchParams;
  const today = todayISO();
  const month = /^\d{4}-\d{2}$/.test(mes ?? "") ? mes! : today.slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const shift = (k: number) => new Date(Date.UTC(y!, m! - 1 + k, 1)).toISOString().slice(0, 7);
  const supabase = await createClient();
  const [msgs, snaps, o, vipSales] = await Promise.all([
    supabase.from("vip_messages").select("*").eq("org_id", s.org.id).order("planned_at", { ascending: false }).limit(500),
    supabase.from("vip_group_snapshots").select("day, members, joins, leaves").eq("org_id", s.org.id).order("day", { ascending: false }).limit(60),
    loadMkOptions(s.org.id),
    can(s.permissions, "comercial") ? supabase.from("sales").select("total, sales_channels!inner(name)").eq("org_id", s.org.id).eq("status", "concluida")
      .ilike("sales_channels.name", "%vip%").gte("sold_at", localToISO(new Date(Date.parse(today + "T12:00:00Z") - 30 * 864e5).toISOString().slice(0, 10), "00:00")) : Promise.resolve({ data: null }),
  ]);
  const rows = (msgs.data ?? []).map((r) => ({ ...r, revenue: num(r.revenue) })) as VipRow[];
  const sn = snaps.data ?? [];
  const members = sn[0]?.members ?? null;
  const m30 = sn.find((x) => x.day <= new Date(Date.parse(today + "T12:00:00Z") - 30 * 864e5).toISOString().slice(0, 10))?.members ?? null;
  const cutoff = Date.parse(today + "T12:00:00Z") - 30 * 864e5;
  const sent30 = rows.filter((r) => r.status === "enviado" && r.sent_at && Date.parse(r.sent_at) >= cutoff);
  const local = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const events: GridEvent[] = rows.filter((r) => r.status !== "cancelado").map((r) => ({ date: local(r.status === "enviado" && r.sent_at ? r.sent_at : r.planned_at), label: r.title,
    tone: (r.kind === "oferta" ? 1 : r.kind === "lancamento" ? 5 : 2) as GridEvent["tone"], meta: r.status === "enviado" ? "enviada" : undefined }));
  const sugg = vipSuggestions(rows, today, members, m30);
  return (
    <div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Membros" value={members !== null ? formatNumber(members) : "—"} hint={sn[0] ? `registrado em ${formatDate(sn[0].day)}` : "registre o tamanho do grupo"} />
        <Kpi label="Crescimento em 30 dias" value={members !== null && m30 !== null ? `${members - m30 >= 0 ? "+" : ""}${members - m30}` : "—"} hint={m30 === null ? "precisa de registro de 30 dias atrás" : undefined} />
        <Kpi label="Mensagens enviadas (30 dias)" value={String(sent30.length)} hint={`${sent30.filter((r) => r.kind === "oferta").length} ofertas`} />
        <Kpi label="Receita atribuída (30 dias)" value={sent30.some((r) => r.revenue !== null) ? formatBRL(sent30.reduce((a, r) => a + (r.revenue ?? 0), 0)) : "—"}
          hint={vipSales.data ? `vendas no canal Grupo VIP: ${formatBRL(vipSales.data.reduce((a, x) => a + Number(x.total), 0))}` : "registre ao marcar o envio"} />
      </div>
      <div className="mt-2 flex justify-end">{can(s.permissions, "marketing", "create") && <SnapshotButton />}</div>

      <SectionTitle>Mensagens</SectionTitle>
      <VipMessages rows={rows} campaigns={opts(o.campaigns)} today={today} canEdit={can(s.permissions, "marketing", "edit")} canApprove={can(s.permissions, "marketing.aprovacao", "edit")} canCreate={can(s.permissions, "marketing", "create")} orgId={s.org.id} />

      <SectionTitle>Calendário de ofertas e lançamentos</SectionTitle>
      <Card><CardContent className="pt-5"><MonthGrid month={month} events={events} today={today} prevHref={`?mes=${shift(-1)}`} nextHref={`?mes=${shift(1)}`}
        legend={[{ tone: 1, label: "Oferta" }, { tone: 5, label: "Lançamento exclusivo" }, { tone: 2, label: "Relacionamento e conteúdo" }]} /></CardContent></Card>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card><CardHeader><div><CardTitle>Sugestões de comunicação</CardTitle><CardDescription>Calculadas a partir das mensagens e registros do grupo</CardDescription></div></CardHeader>
          <CardContent className="pt-2"><ul className="space-y-2 text-[13px]">{sugg.map((x) => <li key={x.title}><p className="font-medium">{x.title}</p><p className="text-muted">{x.detail}</p></li>)}</ul></CardContent></Card>
        <Card><CardHeader><div><CardTitle>Estratégias de aquisição de membros</CardTitle><CardDescription>Boas práticas de referência (não são dados da loja)</CardDescription></div></CardHeader>
          <CardContent className="pt-2"><ul className="space-y-2 text-[13px]">{VIP_ACQUISITION.map((x) => <li key={x.title}><p className="font-medium">{x.title}</p><p className="text-muted">{x.detail}</p></li>)}</ul></CardContent></Card>
      </div>
      <p className="mt-3 text-[12px] text-subtle">A plataforma não envia mensagens no WhatsApp. O envio é feito por uma pessoa no aplicativo e registrado aqui depois de aprovado.</p>
    </div>
  );
}
