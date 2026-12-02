import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/format";
import { extractJson } from "@/lib/ai/claude";
import { trackedClaude } from "@/lib/intelligence/server";
import { STAGE_LABEL, serviceWindow } from "@/lib/whatsapp";

export const runtime = "nodejs";
export const maxDuration = 60;
const body = z.object({ conversation_id: z.uuid(), goal: z.string().max(300).optional() });

/** Sugere respostas para a vendedora revisar. Não envia nada. */
export async function POST(req: NextRequest) {
  const s = await getSession();
  if (!can(s.permissions, "whatsapp", "create")) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Parâmetros inválidos." }, { status: 400 });
  const supabase = await createClient();
  const { data: c } = await supabase.from("wa_conversations").select("id, customer_id, contact_name, stage, interest, last_inbound_at, product_ids").eq("id", p.data.conversation_id).maybeSingle();
  if (!c) return NextResponse.json({ error: "Atendimento não encontrado." }, { status: 404 });
  const today = todayISO();
  const [msgs, cust, camps, prods] = await Promise.all([
    supabase.from("wa_messages").select("direction, body, sent_at").eq("conversation_id", c.id).order("sent_at", { ascending: false }).limit(15),
    c.customer_id ? supabase.from("customers").select("name, usual_sizes, preferred_brand_ids, anonymized_at").eq("id", c.customer_id).single() : Promise.resolve({ data: null }),
    supabase.from("campaigns").select("name, commercial_conditions, ends_on").eq("org_id", s.org.id).in("stage", ["agendada", "em_andamento"]).lte("starts_on", today),
    can(s.permissions, "estoque") ? supabase.from("v_stock_availability").select("available, products!inner(id, name, size, sale_price, promo_price, promo_until, brand_id, active)").eq("org_id", s.org.id).gt("available", 0).limit(400) : Promise.resolve({ data: [] }),
  ]);
  const sizes: string[] = cust.data?.usual_sizes ?? [];
  const brands: string[] = cust.data?.preferred_brand_ids ?? [];
  type Prod = { id: string; name: string; size: string | null; sale_price: number | null; promo_price: number | null; promo_until: string | null; brand_id: string | null; active: boolean };
  const stock = ((prods.data ?? []) as unknown as { available: number; products: Prod }[]).filter((x) => x.products.active);
  const chosen = stock.filter((x) => (c.product_ids as string[]).includes(x.products.id));
  const fit = stock.filter((x) => (!sizes.length || (x.products.size && sizes.includes(x.products.size))) && (!brands.length || (x.products.brand_id && brands.includes(x.products.brand_id)))).slice(0, 6);
  const list = [...chosen, ...fit.filter((x) => !chosen.includes(x))].slice(0, 8).map((x) => {
    const promo = x.products.promo_price !== null && (!x.products.promo_until || x.products.promo_until >= today);
    return `${x.products.name}${x.products.size ? ` tam. ${x.products.size}` : ""} — R$ ${Number(promo ? x.products.promo_price : x.products.sale_price ?? 0).toFixed(2).replace(".", ",")}${promo ? " (preço promocional vigente)" : ""} — ${x.available} disponível(is)`;
  });
  const active = (camps.data ?? []).filter((x) => !x.ends_on || x.ends_on >= today);
  const w = serviceWindow(c.last_inbound_at);
  const history = (msgs.data ?? []).reverse().map((m) => `${m.direction === "in" ? "Cliente" : "Loja"}: ${(m.body ?? "[mídia]").slice(0, 400)}`).join("\n");
  const ctx = [
    `Loja: ${s.org.name} (moda infantil). Etapa do atendimento: ${STAGE_LABEL[c.stage]}.`,
    `Cliente: ${cust.data && !cust.data.anonymized_at ? cust.data.name.split(" ")[0] : c.contact_name?.split(" ")[0] ?? "não identificado"}. Interesse registrado: ${c.interest ?? "—"}.`,
    list.length ? `Produtos DISPONÍVEIS em estoque agora (só estes podem ser citados, com estes preços):\n${list.join("\n")}` : "Nenhum produto específico disponível informado: não cite produtos nem preços.",
    active.length ? `Condições comerciais vigentes: ${active.map((x) => `${x.name}${x.commercial_conditions ? `: ${x.commercial_conditions}` : ""}`).join(" | ")}.` : "Não há promoção vigente: não ofereça desconto.",
    w.open ? `Janela de 24h aberta (${w.minutesLeft} min restantes).` : "Janela de 24h FECHADA: a resposta só poderá ir por template aprovado; ainda assim sugira o texto.",
    p.data.goal ? `Objetivo da vendedora: ${p.data.goal}` : "",
    `Conversa (mais recente por último):\n${history || "(sem mensagens registradas)"}`,
  ].filter(Boolean).join("\n\n");
  const system = `Você sugere respostas de WhatsApp para vendedoras de uma loja de roupas infantis falando com mães, pais e responsáveis.
Regras: português do Brasil, tom acolhedor e objetivo, até 500 caracteres cada, no máximo 1 emoji, sem pressão nem urgência falsa.
Nunca invente produto, tamanho, preço, estoque, prazo, frete ou condição: use só os dados fornecidos; se faltar informação, a resposta deve perguntar ou dizer que vai verificar.
Não peça dados sensíveis nem dados de crianças além do tamanho. Não diga que é IA.
Responda SOMENTE com JSON: {"sugestoes": ["texto 1", "texto 2", "texto 3"]} — três abordagens diferentes (direta, consultiva, com pergunta).`;
  const r = await trackedClaude(supabase, s.org.id, s.user.id, "whatsapp", { system, messages: [{ role: "user", content: ctx }], maxTokens: 900 });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  const j = extractJson<{ sugestoes?: string[] }>(r.text);
  const sug = (j?.sugestoes ?? []).filter((x) => typeof x === "string" && x.trim()).slice(0, 3);
  if (!sug.length) return NextResponse.json({ error: "A IA não retornou sugestões válidas." }, { status: 502 });
  return NextResponse.json({ sugestoes: sug });
}
