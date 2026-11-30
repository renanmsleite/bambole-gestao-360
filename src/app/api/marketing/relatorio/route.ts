import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { todayISO } from "@/lib/format";
import { localToISO } from "@/lib/schemas";
import { adMetrics, sumResults } from "@/lib/marketing/ads";
import { CHANNELS, PIECE_KINDS, PIECE_STATUS, POST_FORMATS, POST_STATUS, STAGE_LABEL } from "@/lib/marketing/formats";
import { brDate as br, sheetsResponse, type Cell, type Sheet } from "@/lib/sheet-response";

export const runtime = "nodejs";
const n = (x: unknown) => (x === null || x === undefined ? null : Number(x));
const isoOr = (v: string | null, d: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : d);
const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;
const addDay = (iso: string) => new Date(Date.parse(iso + "T12:00:00Z") + 864e5).toISOString().slice(0, 10);
const loc = (iso: string | null) => (iso ? new Date(iso).toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }) : "");

async function build(tipo: string, sp: URLSearchParams, orgId: string, mc: number | null): Promise<Sheet[] | null> {
  const supabase = await createClient();
  const today = todayISO();
  const de = isoOr(sp.get("de"), `${today.slice(0, 4)}-01-01`), ate = isoOr(sp.get("ate"), today);
  if (tipo === "campanhas") {
    const { data } = await supabase.from("campaigns").select("id, name, stage, approval_status, starts_on, ends_on, objective, budget, revenue_goal, owner_names, results_notes")
      .eq("org_id", orgId).lte("starts_on", ate).or(`ends_on.gte.${de},ends_on.is.null`).order("starts_on").limit(300);
    const rows: Cell[][] = [];
    for (const c of data ?? []) {
      const { data: r } = await supabase.rpc("get_campaign_results", { p_campaign: c.id });
      const x = (r ?? {}) as Record<string, unknown>;
      rows.push([c.name, STAGE_LABEL[c.stage] ?? c.stage, c.approval_status, br(c.starts_on), br(c.ends_on), c.owner_names, n(c.budget), n(x.gasto_trafego), n(x.custo_influenciadoras), n(x.investimento_considerado),
        n(c.revenue_goal), n(x.faturamento), n(x.vendas), n(x.margem_contribuicao), n(x.roas), n(x.resultado_apos_marketing), c.results_notes]);
    }
    return [{ name: "Campanhas", headers: ["Campanha", "Status", "Aprovação", "Início", "Fim", "Responsáveis", "Investimento previsto", "Gasto em tráfego", "Influenciadoras", "Investimento considerado",
      "Meta", "Faturamento atribuído", "Vendas", "Margem de contribuição", "ROAS", "Resultado após marketing", "Análise"], rows, money: [6, 7, 8, 9, 10, 11, 13, 15] }];
  }
  if (tipo === "trafego") {
    const [{ data: ads }, { data: res }] = await Promise.all([
      supabase.from("ad_campaigns").select("id, name, platform, objective, status, campaigns(name)").eq("org_id", orgId),
      supabase.from("ad_results").select("*").eq("org_id", orgId).gte("period_start", de).lte("period_start", ate),
    ]);
    const rows = (ads ?? []).map((a) => {
      const r = (res ?? []).filter((x) => x.ad_campaign_id === a.id).map((x) => ({ ...x, spend: Number(x.spend), revenue: n(x.revenue) }));
      const t = sumResults(r), m = adMetrics(t, mc);
      return [a.name, a.platform, a.objective, a.status, one(a.campaigns as unknown as { name: string })?.name ?? "", t.spend, t.reach, t.impressions, t.clicks, m.ctr, m.cpc, m.cpm, t.leads, t.conversions,
        m.cac, t.revenue, m.roas, m.breakEvenRoas, m.contribution, m.resultAfterAds] as Cell[];
    }).filter((r) => (r[5] as number) > 0 || sp.get("todas") === "1");
    return [{ name: "Tráfego pago", headers: ["Campanha de anúncios", "Plataforma", "Objetivo", "Situação", "Campanha", "Investimento", "Alcance", "Impressões", "Cliques", "CTR %", "CPC", "CPM", "Leads",
      "Conversões", "CAC", "Receita atribuída", "ROAS", "ROAS de equilíbrio", `Margem gerada (${mc ?? "?"}%)`, "Resultado após anúncios"], rows, money: [5, 10, 11, 14, 15, 18, 19], pct: [9] }];
  }
  if (tipo === "conteudos") {
    const { data } = await supabase.from("editorial_posts").select("scheduled_at, channel, format, title, status, responsible_name, published_url, published_at, campaigns(name)")
      .eq("org_id", orgId).gte("scheduled_at", localToISO(de, "00:00")).lt("scheduled_at", localToISO(addDay(ate), "00:00")).order("scheduled_at");
    return [{ name: "Calendário editorial", headers: ["Data", "Hora", "Canal", "Formato", "Título", "Situação", "Responsável", "Campanha", "Publicado em", "Link"],
      rows: (data ?? []).map((p) => [br(loc(p.scheduled_at).slice(0, 10)), loc(p.scheduled_at).slice(11, 16), CHANNELS[p.channel as keyof typeof CHANNELS], POST_FORMATS[p.format as keyof typeof POST_FORMATS], p.title,
        POST_STATUS[p.status]?.l ?? p.status, p.responsible_name, one(p.campaigns as unknown as { name: string })?.name ?? "", p.published_at ? br(loc(p.published_at).slice(0, 10)) : "", p.published_url]), money: [] }];
  }
  if (tipo === "pecas") {
    const { data } = await supabase.from("creative_pieces").select("created_at, kind, title, status, source, approved_at, content, campaigns(name)").eq("org_id", orgId)
      .gte("created_at", localToISO(de, "00:00")).lt("created_at", localToISO(addDay(ate), "00:00")).order("created_at");
    return [{ name: "Peças criativas", headers: ["Criada em", "Tipo", "Título", "Situação", "Origem", "Aprovada em", "Campanha", "Conteúdo"],
      rows: (data ?? []).map((p) => [br(loc(p.created_at).slice(0, 10)), PIECE_KINDS[p.kind as keyof typeof PIECE_KINDS]?.label ?? p.kind, p.title, PIECE_STATUS[p.status]?.l ?? p.status, p.source === "ia" ? "IA" : "Manual",
        p.approved_at ? br(loc(p.approved_at).slice(0, 10)) : "", one(p.campaigns as unknown as { name: string })?.name ?? "", p.content.slice(0, 30000)]), money: [] }];
  }
  if (tipo === "influenciadoras") {
    const { data } = await supabase.from("influencer_partnerships").select("*, influencers(name, instagram, followers), campaigns(name)").eq("org_id", orgId).order("start_date");
    return [{ name: "Influenciadoras", headers: ["Influenciadora", "Instagram", "Seguidores", "Campanha", "Tipo", "Situação", "Início", "Fim", "Cachê", "Permuta (R$)", "Investimento", "Contrato", "Cupom",
      "Alcance", "Interações", "Cliques", "Pedidos", "Receita atribuída", "Receita ÷ investimento"],
      rows: (data ?? []).map((p) => { const i = one(p.influencers as unknown as { name: string; instagram: string | null; followers: number | null }); const inv = Number(p.fee) + Number(p.barter_value);
        return [i?.name ?? "", i?.instagram ?? "", i?.followers ?? null, one(p.campaigns as unknown as { name: string })?.name ?? "", p.kind, p.status, br(p.start_date), br(p.end_date), n(p.fee), n(p.barter_value), inv,
          p.contract_signed ? "Sim" : "Não", p.coupon_code, p.reach, p.engagements, p.link_clicks, p.coupon_orders, n(p.attributed_revenue), p.attributed_revenue !== null && inv > 0 ? Math.round((Number(p.attributed_revenue) / inv) * 100) / 100 : null] as Cell[]; }),
      money: [8, 9, 10, 17] }];
  }
  if (tipo === "vip") {
    const { data } = await supabase.from("vip_messages").select("planned_at, sent_at, kind, title, status, offer_valid_until, members_at_send, clicks, replies, orders, revenue, content").eq("org_id", orgId)
      .gte("planned_at", localToISO(de, "00:00")).lt("planned_at", localToISO(addDay(ate), "00:00")).order("planned_at");
    return [{ name: "Grupo VIP", headers: ["Planejada", "Enviada", "Tipo", "Título", "Situação", "Oferta válida até", "Membros", "Cliques", "Respostas", "Pedidos", "Receita", "Taxa de clique %", "Mensagem"],
      rows: (data ?? []).map((m) => [loc(m.planned_at).slice(0, 16), loc(m.sent_at).slice(0, 16), m.kind, m.title, m.status, br(m.offer_valid_until), m.members_at_send, m.clicks, m.replies, m.orders, n(m.revenue),
        m.clicks !== null && m.members_at_send ? Math.round((1000 * m.clicks) / m.members_at_send) / 10 : null, m.content]), money: [10], pct: [11] }];
  }
  return null;
}

export async function GET(req: NextRequest) {
  const s = await getSession();
  const sp = req.nextUrl.searchParams;
  if (!can(s.permissions, "marketing", "export")) return NextResponse.json({ error: "Sem permissão para exportar." }, { status: 403 });
  let mc: number | null = null;
  if (sp.get("tipo") === "trafego" && can(s.permissions, "comercial")) {
    const t = todayISO();
    const { data } = await (await createClient()).rpc("sales_window", { p_org: s.org.id, p_unit: null, p_from: new Date(Date.parse(t + "T12:00:00Z") - 90 * 864e5).toISOString().slice(0, 10), p_to: t });
    const v = (data as { margem_contribuicao_pct: number | null } | null)?.margem_contribuicao_pct; mc = v === null || v === undefined ? null : Number(v);
  }
  const sheets = await build(sp.get("tipo") ?? "", sp, s.org.id, mc);
  if (!sheets) return NextResponse.json({ error: "Relatório inválido." }, { status: 400 });
  return sheetsResponse(sheets, sp.get("formato") === "csv" ? "csv" : "xlsx", s.org.name);
}
