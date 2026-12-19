import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/format";
import { extractJson } from "@/lib/ai/claude";
import { trackedClaude } from "@/lib/intelligence/server";
import { DEPARTMENTS, ruleSuggestion } from "@/lib/productivity";

export const runtime = "nodejs";
export const maxDuration = 45;
const body = z.object({ id: z.uuid(), text: z.string().trim().min(2).max(2000) });

/** Sugere classificação para um item da caixa de entrada. Nunca cria nada: o usuário confirma. */
export async function POST(req: NextRequest) {
  const s = await getSession();
  if (!can(s.permissions, "agenda")) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Parâmetros inválidos." }, { status: 400 });
  const today = todayISO();
  const base = ruleSuggestion(p.data.text, today);
  const supabase = await createClient();
  if (!process.env.ANTHROPIC_API_KEY) {
    await supabase.from("inbox_items").update({ ai_suggestion: base }).eq("id", p.data.id);
    return NextResponse.json({ sugestao: base });
  }
  const [members, projects] = await Promise.all([
    supabase.from("memberships").select("user_id, role, profiles(full_name)").eq("org_id", s.org.id).eq("is_api", false).eq("active", true),
    supabase.from("projects").select("id, name").eq("org_id", s.org.id).in("status", ["planejado", "em_andamento"]).limit(30),
  ]);
  const people = (members.data ?? []).map((m) => ({ id: m.user_id, nome: (m.profiles as unknown as { full_name: string | null } | null)?.full_name ?? "—", papel: m.role }));
  const projs = projects.data ?? [];
  const system = `Você organiza a caixa de entrada de uma loja de roupas infantis. Classifique o texto e responda SOMENTE JSON:
{"tipo":"tarefa|lembrete|anotacao|evento","titulo":"curto e acionável","departamento":"${DEPARTMENTS.map(([k]) => k).join("|")}|null","prioridade":"baixa|media|alta|urgente","prazo":"AAAA-MM-DD|null","responsavel_id":"id da lista|null","projeto_id":"id da lista|null","motivo":"uma frase"}
Hoje é ${today}. Só use responsável e projeto das listas; na dúvida, null. Não invente prazos que o texto não sugere.`;
  const ctx = `Texto: ${p.data.text}\nPessoas: ${JSON.stringify(people)}\nProjetos: ${JSON.stringify(projs)}`;
  const r = await trackedClaude(supabase, s.org.id, s.user.id, "agenda", { system, messages: [{ role: "user", content: ctx }], maxTokens: 400 });
  const j = r.ok ? extractJson<Record<string, string | null>>(r.text) : null;
  const ok = (v: unknown, list: string[]) => (typeof v === "string" && list.includes(v) ? v : null);
  const sug = j ? {
    tipo: ok(j.tipo, ["tarefa", "lembrete", "anotacao", "evento"]) ?? base.tipo, titulo: (typeof j.titulo === "string" && j.titulo.trim() ? j.titulo.trim() : base.titulo).slice(0, 200),
    departamento: ok(j.departamento, DEPARTMENTS.map(([k]) => k)), prioridade: ok(j.prioridade, ["baixa", "media", "alta", "urgente"]) ?? base.prioridade,
    prazo: typeof j.prazo === "string" && /^\d{4}-\d{2}-\d{2}$/.test(j.prazo) ? j.prazo : base.prazo, responsavel_id: ok(j.responsavel_id, people.map((x) => x.id)),
    projeto_id: ok(j.projeto_id, projs.map((x) => x.id)), motivo: typeof j.motivo === "string" ? j.motivo.slice(0, 200) : "", origem: "ia" as const,
  } : { ...base, motivo: r.ok ? base.motivo : `${base.motivo} (IA indisponível)` };
  await supabase.from("inbox_items").update({ ai_suggestion: sug }).eq("id", p.data.id);
  return NextResponse.json({ sugestao: sug });
}
