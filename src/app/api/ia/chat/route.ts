import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { apiSession } from "@/lib/intelligence/session";
import { routeQuestion } from "@/lib/intelligence/router";
import { allowedScopes, isSpecialist, SPECIALIST_BY_ID, type SpecialistId } from "@/lib/intelligence/specialists";
import { ASSISTANT_FORMAT, extractTasks, MAX_TOKENS, specialistSystem } from "@/lib/intelligence/prompts";
import { buildContext, runAi } from "@/lib/intelligence/server";

export const runtime = "nodejs";
export const maxDuration = 120;

const body = z.object({
  message: z.string().trim().min(2, "Escreva a pergunta.").max(2000),
  conversation_id: z.uuid().nullable().optional(),
  specialist: z.string().optional(),
});

/** Assistente global e conversas com especialistas. Dados lidos com a sessão de quem pergunta. */
export async function POST(req: NextRequest) {
  const s = await apiSession();
  if (!s) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });
  if (!can(s.permissions, "ia")) return NextResponse.json({ error: "Você não tem acesso à Inteligência Bambolê." }, { status: 403 });
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0]?.message ?? "Pergunta inválida." }, { status: 400 });
  const supabase = await createClient();
  const { message, conversation_id } = p.data;

  let history: { role: "user" | "assistant"; content: string }[] = [];
  let forced: SpecialistId | null = p.data.specialist && p.data.specialist !== "auto" && isSpecialist(p.data.specialist) ? p.data.specialist : null;
  if (conversation_id) {
    const { data: conv } = await supabase.from("ai_conversations").select("id, specialist").eq("id", conversation_id).eq("org_id", s.org.id).maybeSingle();
    if (!conv) return NextResponse.json({ error: "Conversa não encontrada." }, { status: 404 });
    if (!forced && isSpecialist(conv.specialist) && conv.specialist !== "ceo") forced = conv.specialist;
    const { data: msgs } = await supabase.from("ai_messages").select("role, content").eq("conversation_id", conversation_id).order("id", { ascending: false }).limit(10);
    history = (msgs ?? []).reverse().map((m) => ({ role: m.role as "user" | "assistant", content: String(m.content).slice(0, 4000) }));
  }

  const route = routeQuestion(message, forced);
  const sp = SPECIALIST_BY_ID[route.specialist];
  const { allowed, denied } = allowedScopes(route.scopes, (perm) => perm === "socios" ? s.role === "proprietario" : can(s.permissions, perm));
  const ctx = await buildContext(supabase, s.org.id, allowed, sp.knowledge);
  const system = `${specialistSystem(route.specialist, `Pessoa atendida: perfil ${s.role}. ${denied.length ? `Ela NÃO tem acesso a: ${denied.join(", ")}.` : ""}`)}\n\n${ASSISTANT_FORMAT}\n\n${ctx.text}`;

  const r = await runAi({ sb: supabase, org: s.org.id, userId: s.user.id, feature: forced ? "especialista" : "assistente", specialist: route.specialist,
    system, messages: [...history, { role: "user", content: message }], maxTokens: forced ? MAX_TOKENS.especialista : MAX_TOKENS.assistente, scopes: allowed, question: message });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  const { text, tasks } = extractTasks(r.text);

  let convId = conversation_id ?? null;
  if (!convId) {
    const { data: c } = await supabase.from("ai_conversations").insert({ org_id: s.org.id, specialist: forced ?? route.specialist, title: message.slice(0, 120) }).select("id").single();
    convId = c?.id ?? null;
  } else await supabase.from("ai_conversations").update({ updated_at: new Date().toISOString() }).eq("id", convId);
  const meta = { specialist: route.specialist, sources: ctx.sources, denied, tasks, cost_usd: r.cost ?? 0 };
  if (convId) await supabase.from("ai_messages").insert([
    { conversation_id: convId, org_id: s.org.id, role: "user", content: message },
    { conversation_id: convId, org_id: s.org.id, role: "assistant", content: text || "(sem resposta)", meta },
  ]);
  return NextResponse.json({ conversation_id: convId, text, tasks, specialist: route.specialist, specialist_name: sp.name, sources: ctx.sources, denied });
}
