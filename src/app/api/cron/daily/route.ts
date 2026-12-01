import { pushStock, syncOrders } from "@/lib/ecommerce/server";
import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

/**
 * Agendador diário (Vercel Cron, vercel.json). A Vercel envia "Authorization: Bearer <CRON_SECRET>".
 * Processa lembretes vencidos de todas as pessoas e gera o resumo "Suas tarefas de hoje".
 */
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET não configurado" }, { status: 503 });
  const got = Buffer.from(req.headers.get("authorization") ?? ""), exp = Buffer.from(`Bearer ${secret}`);
  if (got.length !== exp.length || !timingSafeEqual(got, exp)) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Service role ausente" }, { status: 503 });
  // Checklists antes do resumo diário (07h em Brasília), para o dia já começar com as execuções geradas.
  const chk = await admin.rpc("generate_checklist_runs", { p_org: null, p_day: null });
  const [rem, dig] = await Promise.all([admin.rpc("process_due_reminders"), admin.rpc("daily_task_digest")]);
  if (rem.error || dig.error || chk.error) { console.error("[cron]", rem.error?.message, dig.error?.message, chk.error?.message); return NextResponse.json({ error: "Falha" }, { status: 500 }); }
  // Loja virtual: pedidos alterados desde a última sincronização e, se ativado, estoque. Falha em uma loja não derruba o cron.
  const ecommerce: Record<string, unknown>[] = [];
  const { data: conns } = await admin.from("ecommerce_connections").select("org_id").eq("status", "conectado");
  for (const c of conns ?? []) {
    try {
      const o = await syncOrders(c.org_id, null);
      const { data: st } = await admin.from("ecommerce_settings").select("auto_stock_push").eq("org_id", c.org_id).maybeSingle();
      const e = st?.auto_stock_push ? await pushStock(c.org_id, null) : null;
      ecommerce.push({ org: c.org_id, pedidos: o.ok ? o.stats : o.error, estoque: e ? (e.ok ? e.stats : e.error) : "manual" });
    } catch (err) { ecommerce.push({ org: c.org_id, erro: err instanceof Error ? err.message : "erro" }); }
  }
  return NextResponse.json({ lembretes: rem.data, resumos: dig.data, checklists: chk.data, ecommerce });
}
