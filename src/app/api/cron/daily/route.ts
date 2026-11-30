import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

/**
 * Agendador diário (Vercel Cron, vercel.json). A Vercel envia "Authorization: Bearer <CRON_SECRET>".
 * Processa lembretes vencidos de todas as pessoas e gera o resumo "Suas tarefas de hoje".
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET não configurado" }, { status: 503 });
  const got = Buffer.from(req.headers.get("authorization") ?? ""), exp = Buffer.from(`Bearer ${secret}`);
  if (got.length !== exp.length || !timingSafeEqual(got, exp)) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Service role ausente" }, { status: 503 });
  const [rem, dig] = await Promise.all([admin.rpc("process_due_reminders"), admin.rpc("daily_task_digest")]);
  if (rem.error || dig.error) { console.error("[cron]", rem.error?.message, dig.error?.message); return NextResponse.json({ error: "Falha" }, { status: 500 }); }
  return NextResponse.json({ lembretes: rem.data, resumos: dig.data });
}
