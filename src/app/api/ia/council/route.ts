import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { apiSession } from "@/lib/intelligence/session";
import { COUNCIL_PROBLEMS, councilScopes, PROBLEM_BY_KEY } from "@/lib/intelligence/problems";
import { allowedScopes, isSpecialist, SPECIALIST_BY_ID, type KnowledgeCategory, type SpecialistId } from "@/lib/intelligence/specialists";
import { councilSystem, MAX_TOKENS, parseCouncil } from "@/lib/intelligence/prompts";
import { buildContext, runAi } from "@/lib/intelligence/server";

export const runtime = "nodejs";
export const maxDuration = 180;

const body = z.object({
  problem_key: z.string().refine((k) => COUNCIL_PROBLEMS.some((p) => p.key === k), "Escolha o problema."),
  details: z.string().trim().max(3000).optional(),
  specialists: z.array(z.string()).max(6).optional(),
}).refine((b) => b.problem_key !== "personalizado" || (b.details?.length ?? 0) >= 10, { path: ["details"], message: "Descreva o problema (pelo menos 10 caracteres)." });

/** Reunião do conselho: especialistas relevantes analisam juntos e devolvem as 9 seções. */
export async function POST(req: NextRequest) {
  const s = await apiSession();
  if (!s) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });
  if (!can(s.permissions, "ia.conselho", "create")) return NextResponse.json({ error: "Você não tem acesso ao Conselho Estratégico." }, { status: 403 });
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0]?.message ?? "Pedido inválido." }, { status: 400 });
  const problem = PROBLEM_BY_KEY[p.data.problem_key]!;
  const chosen = (p.data.specialists ?? []).filter(isSpecialist) as SpecialistId[];
  const specialists = chosen.length >= 2 ? chosen : problem.specialists;
  const supabase = await createClient();
  const { allowed, denied } = allowedScopes(councilScopes(specialists), (perm) => perm === "socios" ? s.role === "proprietario" : can(s.permissions, perm));
  const knowledge = [...new Set(specialists.flatMap((id) => SPECIALIST_BY_ID[id].knowledge))] as KnowledgeCategory[];
  const ctx = await buildContext(supabase, s.org.id, allowed, knowledge);
  const question = `Problema: ${problem.label}. ${problem.description}${p.data.details ? `\nDetalhes dos proprietários: ${p.data.details}` : ""}`;
  const r = await runAi({ sb: supabase, org: s.org.id, userId: s.user.id, feature: "conselho", specialist: specialists.join(","),
    system: `${councilSystem(specialists)}${denied.length ? `\nA pessoa não tem acesso a: ${denied.join(", ")}.` : ""}\n\n${ctx.text}`,
    messages: [{ role: "user", content: question }], maxTokens: MAX_TOKENS.conselho, scopes: allowed, question: problem.label });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  const result = parseCouncil(r.text);
  const { data, error } = await supabase.from("ai_council_sessions").insert({
    org_id: s.org.id, problem_key: problem.key, problem: problem.label, details: p.data.details || null, specialists, scopes: allowed,
    result: result ? { ...result, fontes: ctx.sources, sem_acesso: denied, custo_usd: r.cost ?? 0 } : null, raw_text: result ? null : r.text.slice(0, 20000), status: result ? "ok" : "erro",
  }).select("id").single();
  if (error) return NextResponse.json({ error: "A análise foi feita, mas não foi possível salvá-la." }, { status: 500 });
  return NextResponse.json({ id: data.id, ok: Boolean(result) });
}
