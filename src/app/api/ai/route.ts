import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { ORG_COOKIE } from "@/lib/session";
import { AI_SYSTEM_PROMPT, buildAiContext } from "@/lib/ai-context";
import type { CommandCenterData } from "@/types/command-center";

export const runtime = "nodejs";

const bodySchema = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(4000) })).min(1).max(20),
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
  const context = buildAiContext(orgName, cc as CommandCenterData);

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
        max_tokens: 1500,
        system: `${AI_SYSTEM_PROMPT}\n\nDADOS ATUAIS DA PLATAFORMA (somente o que este usuário pode ver):\n${context}`,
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
