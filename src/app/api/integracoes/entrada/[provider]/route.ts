import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { INBOUND_EVENTS } from "@/lib/integrations/catalog";
import { IDEMPOTENCY_HEADER, ORG_HEADER, SIGNATURE_HEADER, TIMESTAMP_HEADER, verifySignature } from "@/lib/integrations/signature";
import { admin, finishRun, getConnection, getSecret, markResult, startRun } from "@/lib/integrations/server";

export const runtime = "nodejs";
export const maxDuration = 120;

const body = z.object({ evento: z.enum(INBOUND_EVENTS), id: z.string().min(1).max(200).optional(), dados: z.record(z.string(), z.unknown()) });

/**
 * Entrada assinada para ERP e n8n. Requer: x-bambole-org, x-bambole-timestamp, x-bambole-signature (HMAC-SHA256 de "timestamp.corpo")
 * e chave de idempotência (x-idempotency-key ou campo "id"). Reenvio com a mesma chave não reprocessa.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params;
  if (provider !== "erp" && provider !== "n8n") return NextResponse.json({ erro: "Origem não aceita eventos." }, { status: 404 });
  const org = req.headers.get(ORG_HEADER) ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(org)) return NextResponse.json({ erro: "Cabeçalho x-bambole-org ausente ou inválido." }, { status: 400 });
  const raw = await req.text();
  if (raw.length > 2_000_000) return NextResponse.json({ erro: "Corpo maior que 2 MB." }, { status: 413 });
  const a = admin();
  const secret = await getSecret(a, org, provider, "signing_secret").catch(() => null);
  if (!secret) return NextResponse.json({ erro: "Integração não configurada." }, { status: 401 });
  const sig = verifySignature({ body: raw, secret, signature: req.headers.get(SIGNATURE_HEADER), timestamp: req.headers.get(TIMESTAMP_HEADER) });
  if (!sig.ok) return NextResponse.json({ erro: sig.reason }, { status: 401 });
  let parsed: z.infer<typeof body>;
  try { parsed = body.parse(JSON.parse(raw)); } catch (e) { return NextResponse.json({ erro: "JSON inválido ou evento não suportado.", detalhe: e instanceof z.ZodError ? e.issues[0]?.message : undefined }, { status: 400 }); }
  const key = req.headers.get(IDEMPOTENCY_HEADER) ?? parsed.id;
  if (!key) return NextResponse.json({ erro: "Informe a chave de idempotência (x-idempotency-key ou campo id)." }, { status: 400 });

  const conn = await getConnection(a, org, provider);
  if (conn.status === "desativada") return NextResponse.json({ erro: "Integração desativada." }, { status: 423 });
  const { data: ev, error: insErr } = await a.from("integration_events").insert({ org_id: org, provider, idempotency_key: key, event_type: parsed.evento,
    payload: { evento: parsed.evento, itens: Array.isArray(Object.values(parsed.dados).find(Array.isArray)) ? (Object.values(parsed.dados).find(Array.isArray) as unknown[]).length : undefined } }).select("id").single();
  if (insErr) {
    const { data: prev } = await a.from("integration_events").select("status, result, error").eq("org_id", org).eq("provider", provider).eq("idempotency_key", key).maybeSingle();
    return NextResponse.json({ duplicado: true, status: prev?.status, resultado: prev?.result ?? null, erro: prev?.error ?? null }, { status: 200 });
  }
  const runId = await startRun(a, org, provider, "webhook", "webhook", null, { message: `Entrada: ${parsed.evento}` });
  const { data, error } = await a.rpc("integration_ingest", { p_org: org, p_provider: provider, p_type: parsed.evento, p_data: parsed.dados });
  if (error) {
    await a.from("integration_events").update({ status: "erro", attempts: 1, error: error.message.slice(0, 1000), processed_at: new Date().toISOString() }).eq("id", ev.id);
    await finishRun(a, runId, "erro", {}, `Entrada: ${parsed.evento}`, error.message);
    await markResult(a, org, provider, { ok: false, error: `Evento ${parsed.evento}: ${error.message}`, auth: true });
    return NextResponse.json({ erro: error.message }, { status: 422 });
  }
  await a.from("integration_events").update({ status: "processado", attempts: 1, result: data, processed_at: new Date().toISOString() }).eq("id", ev.id);
  await finishRun(a, runId, "sucesso", typeof data === "object" && data ? Object.fromEntries(Object.entries(data as Record<string, unknown>).filter(([, v]) => typeof v === "number" || typeof v === "string")) as Record<string, number | string> : {}, `Entrada: ${parsed.evento}`);
  await markResult(a, org, provider, { ok: true, sync: true });
  return NextResponse.json({ ok: true, resultado: data });
}
