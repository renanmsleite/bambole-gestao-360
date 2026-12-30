import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendBillAlerts } from "@/lib/push/server";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Aviso de boletos no celular, todo dia por volta das 8h de Brasília (vercel.json). Autorização: Bearer CRON_SECRET. */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET não configurado" }, { status: 503 });
  const got = Buffer.from(req.headers.get("authorization") ?? ""), exp = Buffer.from(`Bearer ${secret}`);
  if (got.length !== exp.length || !timingSafeEqual(got, exp)) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Service role ausente" }, { status: 503 });
  try { return NextResponse.json(await sendBillAlerts(admin)); }
  catch (e) { console.error("[avisos]", e instanceof Error ? e.message : e); return NextResponse.json({ error: "Falha" }, { status: 500 }); }
}
