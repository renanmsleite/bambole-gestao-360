import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { admin, runDueSyncs } from "@/lib/integrations/server";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Executa as sincronizações automáticas devidas. Para o n8n agendar com mais frequência que o cron diário. Autorização: Bearer CRON_SECRET. */
export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ erro: "CRON_SECRET não configurado" }, { status: 503 });
  const got = Buffer.from(req.headers.get("authorization") ?? ""), exp = Buffer.from(`Bearer ${secret}`);
  if (got.length !== exp.length || !timingSafeEqual(got, exp)) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  return NextResponse.json({ sincronizacoes: await runDueSyncs(admin()) });
}
