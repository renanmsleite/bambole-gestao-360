import { pushStock, syncOrders } from "@/lib/ecommerce/server";
import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayISO } from "@/lib/format";
import { generateReport } from "@/lib/intelligence/server";
import { emitN8n, runDueSyncs } from "@/lib/integrations/server";

export const runtime = "nodejs";

/**
 * Agendador diário (Vercel Cron, vercel.json). A Vercel envia "Authorization: Bearer <CRON_SECRET>".
 * Processa lembretes vencidos de todas as pessoas e gera o resumo "Suas tarefas de hoje".
 */
export const maxDuration = 300;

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
  // Inteligência Bambolê: alertas proativos e relatórios executivos configurados. Falha em uma empresa não derruba as outras.
  const ia: Record<string, unknown>[] = [];
  const dow = new Date(`${todayISO()}T12:00:00Z`).getUTCDay();
  const { data: sets } = await admin.from("ai_settings").select("org_id, alerts_enabled, daily_report, weekly_report, weekly_weekday, report_recipients");
  for (const st of sets ?? []) {
    const out: Record<string, unknown> = { org: st.org_id };
    try {
      if (st.alerts_enabled) {
        const a = await admin.rpc("ai_refresh_alerts", { p_org: st.org_id }); out.alertas = a.error ? a.error.message : a.data;
        const { data: fresh } = await admin.from("ai_alerts").select("rule, severity, title, detail").eq("org_id", st.org_id).eq("status", "aberto").gte("first_seen_at", new Date(Date.now() - 864e5).toISOString());
        for (const al of fresh ?? []) await emitN8n(admin, st.org_id, "alerta.aberto", al).catch(() => undefined);
      }
      const kinds = [...(st.daily_report ? ["diario" as const] : []), ...(st.weekly_report && st.weekly_weekday === dow ? ["semanal" as const] : [])];
      for (const kind of kinds) {
        const r = await generateReport(admin, st.org_id, kind, null);
        out[kind] = r.ok ? r.status : r.error;
        if (r.ok) {
          await notifyReport(admin, st.org_id, (st.report_recipients ?? []) as string[], kind, r.id);
          await emitN8n(admin, st.org_id, "relatorio.pronto", { tipo: kind, link: `/inteligencia/relatorios/${r.id}` }).catch(() => undefined);
        }
      }
    } catch (err) { out.erro = err instanceof Error ? err.message : "erro"; }
    ia.push(out);
  }
  // Central de integrações: sincronizações automáticas devidas (com reagendamento após falhas)
  const integracoes = await runDueSyncs(admin).catch((e) => [{ erro: e instanceof Error ? e.message : "erro" }]);
  return NextResponse.json({ lembretes: rem.data, resumos: dig.data, checklists: chk.data, ecommerce, ia, integracoes });
}

/** Avisa quem pode ver relatórios: a lista configurada (filtrada pela permissão) ou, sem lista, os proprietários. */
async function notifyReport(admin: NonNullable<ReturnType<typeof createAdminClient>>, org: string, recipients: string[], kind: "diario" | "semanal", id: string) {
  const { data: members } = await admin.from("memberships").select("user_id, role").eq("org_id", org).eq("is_api", false).eq("active", true);
  let users = (members ?? []).filter((m) => m.role === "proprietario").map((m) => m.user_id as string);
  if (recipients.length) {
    const active = new Set((members ?? []).map((m) => m.user_id as string));
    const checks = await Promise.all(recipients.filter((u) => active.has(u)).map(async (u) => {
      const { data, error } = await admin.rpc("perm_of", { p_org: org, p_user: u, p_key: "ia.relatorios", p_action: "view" });
      return !error && data === true ? u : null;
    }));
    users = checks.filter((u): u is string => Boolean(u));
  }
  if (!users.length) return;
  await admin.from("notifications").insert(users.map((u) => ({ org_id: org, user_id: u, title: kind === "diario" ? "Relatório executivo diário pronto" : "Relatório executivo semanal pronto",
    body: "Situação financeira, metas, oportunidades, riscos e recomendações.", link: `/inteligencia/relatorios/${id}` })));
}
