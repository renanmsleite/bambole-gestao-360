import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate, todayISO } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePartner } from "@/modules/socios/access";
import { OUTCOME } from "@/modules/socios/fields";
import { DeleteButton, SocForm } from "@/modules/socios/ui/controls";

export const metadata: Metadata = { title: "Diário de decisões" };
const FILTERS: [string, string][] = [["todas", "Todas"], ["avaliar", "Para avaliar"], ["pendente", "Aguardando"], ["avaliadas", "Avaliadas"]];

export default async function DecisionsPage({ searchParams }: { searchParams: Promise<{ f?: string; tag?: string }> }) {
  const s = await requirePartner();
  const supabase = await createClient();
  const sp = await searchParams, today = todayISO(), f = sp.f ?? "todas";
  let q = supabase.from("decision_log").select("id, title, decided_on, context, justification, data_used, investment, risks, expected_result, review_on, actual_result, outcome, reviewed_at, tags").eq("org_id", s.org.id).order("decided_on", { ascending: false }).limit(200);
  if (f === "avaliar") q = q.eq("outcome", "pendente").lte("review_on", today);
  else if (f === "pendente") q = q.eq("outcome", "pendente");
  else if (f === "avaliadas") q = q.neq("outcome", "pendente");
  if (sp.tag) q = q.contains("tags", [sp.tag]);
  const { data } = await q;
  const rows = data ?? [];
  const { data: stats } = await supabase.from("decision_log").select("outcome").eq("org_id", s.org.id).neq("outcome", "pendente");
  const ev = stats ?? [], hit = ev.filter((x) => x.outcome === "acertou").length, part = ev.filter((x) => x.outcome === "parcial").length;
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5 text-[12px]">{FILTERS.map(([k, l]) => <Link key={k} href={`?f=${k}`} className={`rounded-full border px-2.5 py-1 ${k === f ? "border-primary" : "border-border"}`}>{l}</Link>)}
          {sp.tag && <Link href={`?f=${f}`} className="rounded-full border border-primary px-2.5 py-1">#{sp.tag} ✕</Link>}</div>
        <SocForm kind="decision" variant="default" defaults={{ decided_on: today }} />
      </div>
      {ev.length > 0 && <p className="text-[13px] text-muted">{ev.length} decisão(ões) avaliada(s): {hit} acertaram, {part} parcialmente, {ev.length - hit - part} não deram certo.</p>}
      {rows.length === 0 ? <Card><CardContent className="py-4 text-[13px] text-muted">Registre as decisões relevantes com o contexto e os dados daquele momento e marque quando avaliar. Depois, compare o resultado efetivo com o esperado: é assim que a sociedade aprende com os próprios acertos e erros.</CardContent></Card>
        : rows.map((d) => { const due = d.outcome === "pendente" && d.review_on && d.review_on <= today; return (
          <Card key={d.id}><CardHeader><CardTitle>{d.title} <span className="ml-1 text-[12px] font-normal text-muted">· {formatDate(d.decided_on)}</span></CardTitle>
            <div className="flex items-center gap-1"><Badge variant={d.outcome === "acertou" ? "success" : d.outcome === "errou" ? "danger" : d.outcome === "parcial" ? "warning" : due ? "danger" : "outline"}>{due ? "Avaliar agora" : OUTCOME[d.outcome]}</Badge>
              <SocForm kind="review" row={d} label="Avaliar" /><SocForm kind="decision" edit row={{ ...d, tags: (d.tags ?? []).join(", ") }} /><DeleteButton kind="decision" id={d.id} what="a decisão" /></div></CardHeader>
            <CardContent className="grid gap-2 pt-1 text-[13px] md:grid-cols-2">
              {([["Contexto", d.context], ["Justificativa", d.justification], ["Dados utilizados", d.data_used], ["Riscos", d.risks], ["Resultado esperado", d.expected_result], ["Resultado efetivo", d.actual_result]] as const)
                .filter(([, v]) => v).map(([l, v]) => <div key={l}><p className="text-[12px] text-muted">{l}</p><p className="whitespace-pre-line">{v}</p></div>)}
              <p className="text-[12px] text-muted md:col-span-2">Investimento {d.investment !== null ? formatBRL(d.investment) : "não informado"} · avaliação {d.review_on ? `prevista para ${formatDate(d.review_on)}` : "sem prazo"}{d.reviewed_at ? ` · avaliada em ${formatDate(d.reviewed_at)}` : ""}
                {(d.tags ?? []).map((t: string) => <Link key={t} href={`?f=${f}&tag=${encodeURIComponent(t)}`} className="ml-2 underline">#{t}</Link>)}</p>
            </CardContent></Card>); })}
    </div>
  );
}
