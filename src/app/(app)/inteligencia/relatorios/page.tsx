import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { GenerateReport } from "@/modules/inteligencia/ui/controls";

export const metadata: Metadata = { title: "Relatórios executivos" };
const STATUS: Record<string, string> = { ok: "com análise da IA", sem_ia: "só números (IA não configurada)", erro: "só números (análise falhou)", desativada: "só números", orcamento: "só números (orçamento da IA)" };
const WD = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

export default async function ReportsPage() {
  const s = await getSession();
  if (!can(s.permissions, "ia.relatorios")) return <EmptyState title="Sem acesso aos relatórios executivos" />;
  const supabase = await createClient();
  const [{ data }, { data: st }] = await Promise.all([
    supabase.from("ai_reports").select("id, kind, period_start, period_end, analysis_status, generated_by, created_at").eq("org_id", s.org.id).order("period_start", { ascending: false }).order("kind").limit(60),
    supabase.from("ai_settings").select("daily_report, weekly_report, weekly_weekday").eq("org_id", s.org.id).maybeSingle(),
  ]);
  return (
    <div className="grid gap-3">
      <Card><CardContent className="flex flex-wrap items-center justify-between gap-3 py-3 text-[13px]">
        <p className="max-w-2xl text-muted">Rotina automática: diário {st?.daily_report ? "ativo (07h)" : "desligado"} · semanal {st?.weekly_report ? `ativo (${WD[st.weekly_weekday] ?? ""}, 07h, semana anterior)` : "desligado"}. Os números são calculados por regras; a IA só comenta riscos e recomendações. {can(s.permissions, "ia.configuracoes") && <Link href="/inteligencia/configuracoes" className="underline">Configurar</Link>}</p>
        {can(s.permissions, "ia.relatorios", "create") && <div className="flex gap-2"><GenerateReport kind="diario" /><GenerateReport kind="semanal" /></div>}
      </CardContent></Card>
      <Card><CardHeader><CardTitle>Relatórios gerados</CardTitle></CardHeader>
        <CardContent className="pt-1 text-[13px]">
          {(data ?? []).length === 0 ? <p className="text-muted">Nenhum relatório ainda. Gere agora ou ative a rotina automática.</p> : (
            <table className="w-full"><thead><tr className="text-left text-[12px] text-muted"><th className="py-1 font-normal">Relatório</th><th className="font-normal">Período</th><th className="font-normal">Conteúdo</th><th className="font-normal">Gerado</th></tr></thead>
              <tbody>{(data ?? []).map((r) => <tr key={r.id} className="border-t border-border"><td className="py-1.5"><Link href={`/inteligencia/relatorios/${r.id}`} className="font-medium underline">{r.kind === "diario" ? "Diário" : "Semanal"}</Link></td>
                <td>{r.kind === "diario" ? formatDate(r.period_start) : `${formatDate(r.period_start)} a ${formatDate(r.period_end)}`}</td>
                <td><Badge variant={r.analysis_status === "ok" ? "success" : "outline"}>{STATUS[r.analysis_status]}</Badge></td>
                <td className="text-[12px] text-muted">{formatDateTime(r.created_at)} · {r.generated_by ? "manual" : "rotina"}</td></tr>)}</tbody></table>)}
        </CardContent></Card>
    </div>
  );
}
