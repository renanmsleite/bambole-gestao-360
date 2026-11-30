import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { ORG_COOKIE } from "@/lib/session";
import { AI_SYSTEM_PROMPT, buildAiContext } from "@/lib/ai-context";
import type { CommandCenterData } from "@/types/command-center";
import { buildPurchasingAiContext, PURCHASING_AI_RULES } from "@/lib/purchasing/ai-context";
import { buildPurchaseInsights } from "@/lib/purchasing/insights";
import type { OpenToBuy, SupplierMetricsResult } from "@/lib/purchasing/types";
import { buildCommercialAiContext, COMMERCIAL_AI_RULES } from "@/lib/commercial/ai-context";
import { buildCommercialInsights } from "@/lib/commercial/insights";
import type { CommercialIntelligence, CommercialOverview } from "@/lib/commercial/types";

export const runtime = "nodejs";

const bodySchema = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(4000) })).min(1).max(20),
  topic: z.enum(["geral", "compras", "comercial"]).default("geral"),
});

/** Proxy seguro para a Claude API: a chave fica só no servidor. */
export async function POST(req: NextRequest) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "A Inteligência Bambolê ainda não foi configurada (ANTHROPIC_API_KEY ausente no servidor)." }, { status: 503 });

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Mensagem inválida." }, { status: 400 });

  const { data: memberships } = await supabase.from("memberships").select("org_id, organizations(name)").eq("user_id", user.id).eq("active", true);
  const preferred = (await cookies()).get(ORG_COOKIE)?.value;
  const m = memberships?.find((x) => x.org_id === preferred) ?? memberships?.[0];
  if (!m) return NextResponse.json({ error: "Sem empresa vinculada." }, { status: 403 });

  const { data: allowed } = await supabase.rpc("has_perm", { p_org: m.org_id, p_key: "ia", p_action: "view" });
  if (!allowed) return NextResponse.json({ error: "Você não tem acesso à Inteligência Bambolê." }, { status: 403 });

  const { data: cc, error } = await supabase.rpc("get_command_center", { p_org: m.org_id });
  if (error) return NextResponse.json({ error: "Não foi possível montar o contexto de dados." }, { status: 500 });
  const orgName = ((Array.isArray(m.organizations) ? m.organizations[0] : m.organizations) as { name: string } | null)?.name ?? "Bambolê";
  let context = buildAiContext(orgName, cc as CommandCenterData);
  let rules = "";
  if (parsed.data.topic === "compras") {
    const { data: canBuy } = await supabase.rpc("has_perm", { p_org: m.org_id, p_key: "compras", p_action: "view" });
    if (!canBuy) return NextResponse.json({ error: "Você não tem acesso a Compras." }, { status: 403 });
    const today = (cc as CommandCenterData).reference.today;
    const from = new Date(Date.parse(today + "T12:00:00Z") - 365 * 864e5).toISOString().slice(0, 10);
    const [met, otb, pos] = await Promise.all([
      supabase.rpc("get_supplier_metrics", { p_org: m.org_id, p_from: from, p_to: today, p_supplier: null }),
      supabase.rpc("get_open_to_buy", { p_org: m.org_id, p_month: null, p_months: 3 }),
      supabase.from("purchase_orders").select("code, status, total, expected_delivery_date, suppliers(name)").eq("org_id", m.org_id)
        .in("status", ["rascunho", "aguardando_aprovacao", "aprovado", "parcialmente_recebido"]).order("expected_delivery_date").limit(30),
    ]);
    const metrics = (met.data as SupplierMetricsResult | null) ?? null, o = (otb.data as OpenToBuy | null) ?? null;
    context += "\n\n" + buildPurchasingAiContext({ metrics, otb: o, insights: buildPurchaseInsights(metrics?.suppliers ?? [], o),
      pending: (pos.data ?? []).map((p) => ({ code: p.code, status: p.status, total: Number(p.total), expected: p.expected_delivery_date,
        supplier: ((Array.isArray(p.suppliers) ? p.suppliers[0] : p.suppliers) as { name: string } | null)?.name ?? "—" })) });
    rules = PURCHASING_AI_RULES;
  }
  if (parsed.data.topic === "comercial") {
    const { data: canSell } = await supabase.rpc("has_perm", { p_org: m.org_id, p_key: "comercial", p_action: "view" });
    if (!canSell) return NextResponse.json({ error: "Você não tem acesso ao Comercial." }, { status: 403 });
    const today = (cc as CommandCenterData).reference.today;
    const from = new Date(Date.parse(today + "T12:00:00Z") - 89 * 864e5).toISOString().slice(0, 10);
    const [ov, intel] = await Promise.all([
      supabase.rpc("get_commercial_overview", { p_org: m.org_id, p_unit: null, p_from: null, p_to: null }),
      supabase.rpc("get_commercial_intelligence", { p_org: m.org_id, p_unit: null, p_from: from, p_to: today }),
    ]);
    const i = (intel.data as CommercialIntelligence | null) ?? null;
    context += "\n\n" + buildCommercialAiContext((ov.data as CommercialOverview | null) ?? null, i, i ? buildCommercialInsights(i) : []);
    rules = COMMERCIAL_AI_RULES;
  }

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
        max_tokens: 1500,
        system: `${AI_SYSTEM_PROMPT}${rules}\n\nDADOS ATUAIS DA PLATAFORMA (somente o que este usuário pode ver):\n${context}`,
        messages: parsed.data.messages,
      }),
      signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) {
      console.error("[ai] claude api", res.status, await res.text().catch(() => ""));
      return NextResponse.json({ error: "A IA não respondeu agora. Tente novamente em instantes." }, { status: 502 });
    }
    const json = (await res.json()) as { content?: { type: string; text?: string }[] };
    const text = json.content?.filter((c) => c.type === "text").map((c) => c.text).join("\n").trim() ?? "";
    return NextResponse.json({ text });
  } catch (e) {
    console.error("[ai]", e);
    return NextResponse.json({ error: "Tempo de resposta da IA excedido." }, { status: 504 });
  }
}
