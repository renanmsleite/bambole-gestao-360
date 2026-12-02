import { trackedClaude } from "@/lib/intelligence/server";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { todayISO } from "@/lib/format";
import { contactAllowed, firstName, TASK_KINDS } from "@/lib/crm";

export const runtime = "nodejs";
export const maxDuration = 60;
const body = z.object({
  customer_id: z.uuid(), kind: z.enum(Object.keys(TASK_KINDS) as [string, ...string[]]),
  products: z.array(z.object({ nome: z.string().max(160), tamanho: z.string().max(20).nullish(), preco: z.number().nullish() })).max(5).optional(),
});

/** Sugere o texto de uma abordagem personalizada. Não envia nada: a vendedora edita e envia pelo próprio WhatsApp. */
export async function POST(req: NextRequest) {
  const s = await getSession();
  if (!can(s.permissions, "crm", "create")) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Parâmetros inválidos." }, { status: 400 });
  const supabase = await createClient();
  const today = todayISO();
  const [cust, consent, stats, last, camps] = await Promise.all([
    supabase.from("customers").select("name, preferred_contact, usual_sizes, interest_categories, anonymized_at").eq("id", p.data.customer_id).eq("org_id", s.org.id).maybeSingle(),
    supabase.rpc("customer_consent_status", { p_customer: p.data.customer_id }),
    supabase.rpc("crm_customer_stats", { p_org: s.org.id }),
    supabase.from("customer_interactions").select("occurred_at, kind, summary, outcome").eq("customer_id", p.data.customer_id).order("occurred_at", { ascending: false }).limit(3),
    supabase.from("campaigns").select("name, ends_on, commercial_conditions").eq("org_id", s.org.id).in("stage", ["agendada", "em_andamento"]).lte("starts_on", today),
  ]);
  const c = cust.data;
  if (!c || c.anonymized_at) return NextResponse.json({ error: "Cliente não encontrado." }, { status: 404 });
  const allowed = contactAllowed(p.data.kind, (consent.data ?? {}) as Record<string, { granted: boolean }>);
  if (!allowed.ok) return NextResponse.json({ error: allowed.reason }, { status: 422 });
  const st = ((stats.data ?? []) as { customer_id: string; orders: number; days_since: number | null; top_brands: { nome: string }[]; top_sizes: { nome: string }[]; top_categories: { nome: string }[] }[])
    .find((x) => x.customer_id === p.data.customer_id);
  const active = (camps.data ?? []).filter((x) => !x.ends_on || x.ends_on >= today);
  const lines = [
    `Loja: ${s.org.name} (moda infantil). Hoje: ${today}.`,
    `Tipo de contato: ${TASK_KINDS[p.data.kind]}.`,
    `Primeiro nome do responsável: ${firstName(c.name)}.`,
    st ? `Compras: ${st.orders}; última há ${st.days_since ?? "?"} dias. Marcas que mais compra: ${st.top_brands.map((b) => b.nome).join(", ") || "—"}. Tamanhos comprados: ${st.top_sizes.map((z) => z.nome).join(", ") || "—"}. Categorias: ${st.top_categories.map((x) => x.nome).join(", ") || "—"}.` : "Sem compras registradas.",
    `Tamanhos declarados: ${(c.usual_sizes as string[]).join(", ") || "—"}. Interesses: ${(c.interest_categories as string[]).join(", ") || "—"}.`,
    p.data.products?.length ? `Peças disponíveis em estoque agora (pode citar): ${p.data.products.map((x) => `${x.nome}${x.tamanho ? ` tam. ${x.tamanho}` : ""}${x.preco ? ` R$ ${x.preco.toFixed(2).replace(".", ",")}` : ""}`).join("; ")}.` : "Nenhuma peça específica: não cite produtos.",
    active.length ? `Condições comerciais VIGENTES (só estas podem ser citadas): ${active.map((x) => `${x.name}${x.commercial_conditions ? `: ${x.commercial_conditions}` : ""}${x.ends_on ? ` (até ${x.ends_on})` : ""}`).join(" | ")}.` : "Não há condição promocional vigente: não ofereça desconto nem promoção.",
    (last.data ?? []).length ? `Últimos contatos: ${last.data!.map((i) => `${i.occurred_at.slice(0, 10)} ${i.kind}${i.outcome ? ` (${i.outcome})` : ""}`).join("; ")}.` : "",
  ].filter(Boolean).join("\n");
  const system = `Você escreve mensagens curtas de WhatsApp para vendedoras de uma loja de roupas infantis falarem com responsáveis (mães, pais, avós).
Regras: português do Brasil, tom caloroso e respeitoso, no máximo 450 caracteres, no máximo 1 emoji, sem pressão de venda, sem urgência falsa.
Nunca invente produtos, preços, descontos, prazos ou condições: use só o que estiver nos dados. Não mencione nomes, idades ou dados de crianças. Não diga que a mensagem foi gerada por IA.
Responda apenas com o texto da mensagem, sem aspas.`;
  const r = await trackedClaude(supabase, s.org.id, s.user.id, "crm", { system, messages: [{ role: "user", content: lines }], maxTokens: 400 });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ message: r.text.trim().replace(/^"|"$/g, "") });
}
