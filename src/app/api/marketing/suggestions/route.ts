import { trackedClaude } from "@/lib/intelligence/server";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { formatBRL, todayISO } from "@/lib/format";
import { buildWeeklySuggestions, type MarketingRadar } from "@/lib/marketing/radar";
import { datesInRange } from "@/lib/marketing/calendar";
import { GENERATION_RULES } from "@/lib/marketing/prompt";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Sugestões semanais com IA a partir do radar (dados reais). Salvas para consulta; nada é executado. */
export async function POST() {
  const s = await getSession();
  if (!can(s.permissions, "marketing", "create")) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  const supabase = await createClient();
  const today = todayISO();
  const [radar, ov] = await Promise.all([supabase.rpc("get_marketing_radar", { p_org: s.org.id }), supabase.rpc("get_marketing_overview", { p_org: s.org.id })]);
  if (radar.error) return NextResponse.json({ error: "Não foi possível montar o radar." }, { status: 500 });
  const r = radar.data as MarketingRadar;
  const mc = r.meta?.margem_pct === null || r.meta?.margem_pct === undefined ? null : Number(r.meta.margem_pct);
  const rules = buildWeeklySuggestions(r, mc);
  const in60 = new Date(Date.parse(today + "T12:00:00Z") + 60 * 864e5).toISOString().slice(0, 10);
  const ctx = [
    `Hoje: ${today}.`,
    `Datas comerciais nos próximos 60 dias: ${datesInRange(today, in60, r.store_anniversary).map((d) => `${d.name} ${d.date} (preparo desde ${d.prepStart})`).join("; ") || "nenhuma"}.`,
    r.meta ? `Meta do mês: ${r.meta.meta ? formatBRL(r.meta.meta) : "não cadastrada"}; realizado ${formatBRL(r.meta.realizado)}; ${r.meta.dias_restantes} dias de funcionamento restantes; margem de contribuição ${mc ?? "indisponível"}%; desconto médio ${r.meta.desconto_medio_pct ?? "indisponível"}%.` : "Sem acesso a vendas.",
    `Caixa projetado 30 dias: ${r.caixa_30d === null ? "indisponível" : formatBRL(r.caixa_30d)}.`,
    r.plano ? `Plano vigente "${r.plano.title}": verba ${formatBRL(r.plano.budget)}, comprometido ${formatBRL(r.plano.comprometido)}.` : "Nenhum plano de marketing aprovado vigente.",
    r.estoque_parado === null ? "Estoque: não cadastrado (não recomendar promoção de produto específico)." :
      `Estoque parado (sem venda há ${r.stale_days}+ dias): ${r.estoque_parado.slice(0, 15).map((p) => `${p.nome} ${p.qtd}un preço ${p.preco ?? "?"} margem ${p.margem_pct ?? "?"}% desconto máx ${p.desconto_maximo_pct ?? "?"}% clientes da marca ${p.clientes_da_marca}`).join("; ") || "nenhum"}.`,
    r.publico ? `Público: ${r.publico.clientes} clientes, ${r.publico.com_consentimento} com consentimento de marketing, ${r.publico.inativos_90d} inativos há 90 dias.` : "Sem acesso ao CRM.",
    `Campanhas vigentes: ${r.campanhas_vigentes.map((c) => `${c.name} (${c.starts_on} a ${c.ends_on ?? "?"}): ${c.conditions ?? "sem condição"}`).join(" | ") || "nenhuma"}.`,
    `Coleções a lançar: ${(r.colecoes ?? []).map((c) => `${c.name} ${c.launch_date}`).join("; ") || "nenhuma registrada"}.`,
    `Grupo VIP: último envio ${r.vip.ultimo_envio ?? "nunca registrado"}, ${r.vip.proximos} mensagens planejadas para 7 dias. Posts planejados 7 dias: ${r.posts_7d}.`,
    ov.data ? `Investimento do mês: tráfego ${formatBRL((ov.data as { investimento_mes: { trafego: number } }).investimento_mes.trafego)}.` : "",
    `Alertas por regra: ${rules.map((x) => x.title).join(" | ") || "nenhum"}.`,
  ].join("\n");
  const ai = await trackedClaude(supabase, s.org.id, s.user.id, "marketing", { system: GENERATION_RULES + `
Agora você atua como diretor de marketing. Monte as sugestões da semana para a Bambolê usando SOMENTE os dados abaixo.
Antes de sugerir qualquer promoção, verifique estoque disponível, estoque parado, margem, desconto máximo, público interessado, meta e caixa; se um desses dados não existir, diga isso e prefira ação sem desconto.
Formato: três seções com títulos "Campanhas da semana" (até 3, cada uma com objetivo, público, mecânica, canais e indicador), "Conteúdos" (5 ideias com canal e formato) e "Oportunidades e riscos" (até 5 itens). Seja direto e honesto; aponte o que falta registrar.`,
    messages: [{ role: "user", content: ctx }], maxTokens: 2500 });
  if (!ai.ok) return NextResponse.json({ error: ai.error }, { status: ai.status });
  const day = new Date(Date.parse(today + "T12:00:00Z")); day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  const { error } = await supabase.from("marketing_suggestions").insert({ org_id: s.org.id, week_start: day.toISOString().slice(0, 10), source: "ia", content: ai.text });
  if (error) return NextResponse.json({ error: "Sugestão gerada, mas não foi possível salvar." }, { status: 500 });
  return NextResponse.json({ text: ai.text });
}
