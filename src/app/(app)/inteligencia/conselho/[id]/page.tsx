import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AiMarkdown } from "@/components/ai/markdown";
import { isSpecialist, SPECIALIST_BY_ID } from "@/lib/intelligence/specialists";
import type { CouncilResult } from "@/lib/intelligence/prompts";
import { DeleteCouncil } from "@/modules/inteligencia/ui/controls";
import { TaskConfirm } from "@/modules/inteligencia/ui/task-confirm";

export const metadata: Metadata = { title: "Análise do conselho" };
const KIND: Record<string, [string, "success" | "info" | "warning" | "accent"]> = { fato: ["Fato", "success"], estimativa: ["Estimativa", "info"], hipotese: ["Hipótese", "warning"], recomendacao: ["Recomendação", "accent"] };
const LEVEL: Record<string, "danger" | "warning" | "default"> = { alta: "danger", alto: "danger", media: "warning", medio: "warning", baixa: "default", baixo: "default" };

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return <Card><CardHeader><CardTitle><span className="mr-2 text-muted">{n}.</span>{title}</CardTitle></CardHeader><CardContent className="pt-1 text-[13px]">{children}</CardContent></Card>;
}
const empty = <p className="text-muted">Nada apontado.</p>;

export default async function CouncilResultPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: c } = await supabase.from("ai_council_sessions").select("*").eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!c) notFound();
  const r = c.result as (CouncilResult & { fontes?: { label: string; source: string; asOf: string; ok: boolean; note?: string }[]; sem_acesso?: string[] }) | null;
  const canTasks = can(s.permissions, "agenda", "create");
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><p className="text-[13px]"><Link href="/inteligencia/conselho" className="underline">Conselho</Link> › {c.problem}</p>
          <p className="mt-1 text-[12px] text-muted">{formatDateTime(c.created_at)} · {(c.specialists as string[]).map((x) => isSpecialist(x) ? SPECIALIST_BY_ID[x].name : x).join(", ")}</p>
          {c.details && <p className="mt-1 max-w-3xl whitespace-pre-line text-[13px]">Contexto: {c.details}</p>}</div>
        <DeleteCouncil id={c.id} redirect />
      </div>
      {!r ? (
        <Card><CardContent className="py-4 text-[13px]"><p className="mb-2 text-warning">A resposta veio fora do formato esperado. Segue o texto original:</p>{c.raw_text && <AiMarkdown text={c.raw_text} />}</CardContent></Card>
      ) : (<>
        <Section n={1} title="Diagnóstico"><AiMarkdown text={r.diagnostico || "—"} /></Section>
        <Section n={2} title="Dados utilizados">
          {r.dados_utilizados.length === 0 ? empty : <table className="w-full"><thead><tr className="text-left text-[12px] text-muted"><th className="py-1 font-normal">Dado</th><th className="font-normal">Valor</th><th className="font-normal">Fonte</th><th className="font-normal">Data</th></tr></thead>
            <tbody>{r.dados_utilizados.map((d, i) => <tr key={i} className="border-t border-border"><td className="py-1">{d.dado}</td><td className="tabular">{d.valor}</td><td>{d.fonte}</td><td>{d.data}</td></tr>)}</tbody></table>}
          {r.fontes && <p className="mt-2 text-[11px] text-muted">Pacotes consultados: {r.fontes.map((f) => f.ok ? f.source : `${f.label} (${f.note})`).join(" · ")}.{r.sem_acesso?.length ? ` Fora do seu perfil: ${r.sem_acesso.join(", ")}.` : ""}</p>}
        </Section>
        <div className="grid gap-3 lg:grid-cols-2">
          <Section n={3} title="Problemas identificados">{r.problemas.length === 0 ? empty : <ul className="grid gap-1">{r.problemas.map((p, i) => <li key={i}><Badge variant={KIND[p.tipo]?.[1]} className="mr-1.5">{KIND[p.tipo]?.[0]}</Badge>{p.texto}</li>)}</ul>}</Section>
          <Section n={4} title="Riscos">{r.riscos.length === 0 ? empty : <ul className="grid gap-1">{r.riscos.map((p, i) => <li key={i}>{p.texto} <Badge variant={LEVEL[p.probabilidade]} className="ml-1">probabilidade {p.probabilidade}</Badge><Badge variant={LEVEL[p.impacto]} className="ml-1">impacto {p.impacto}</Badge></li>)}</ul>}</Section>
          <Section n={5} title="Oportunidades">{r.oportunidades.length === 0 ? empty : <ul className="grid gap-1">{r.oportunidades.map((p, i) => <li key={i}><Badge variant={KIND[p.tipo]?.[1]} className="mr-1.5">{KIND[p.tipo]?.[0]}</Badge>{p.texto}</li>)}</ul>}</Section>
          <Section n={6} title="Recomendações">{r.recomendacoes.length === 0 ? empty : <ul className="grid gap-1.5">{r.recomendacoes.map((p, i) => <li key={i}><span className="font-medium">{p.texto}</span>{p.especialista && <span className="text-muted"> — {p.especialista}</span>}{p.justificativa && <span className="block text-[12px] text-muted">{p.justificativa}</span>}</li>)}</ul>}</Section>
        </div>
        <Section n={7} title="Prioridades">{r.prioridades.length === 0 ? empty : <ol className="grid gap-1">{[...r.prioridades].sort((a, b) => a.ordem - b.ordem).map((p, i) => <li key={i}><span className="mr-1.5 font-semibold">{p.ordem || i + 1}.</span>{p.texto}{p.motivo && <span className="text-muted"> — {p.motivo}</span>}</li>)}</ol>}</Section>
        <Section n={8} title="Plano de ação">
          {r.plano_acao.length === 0 ? empty : <table className="w-full"><thead><tr className="text-left text-[12px] text-muted"><th className="py-1 font-normal">Ação</th><th className="font-normal">Responsável sugerido</th><th className="font-normal">Prazo</th><th className="font-normal">Indicador</th><th /></tr></thead>
            <tbody>{r.plano_acao.map((a, i) => <tr key={i} className="border-t border-border"><td className="py-1.5">{a.acao}</td><td>{a.responsavel_sugerido}</td><td>{a.prazo_dias !== null ? `${a.prazo_dias} dia(s)` : "—"}</td><td className="text-[12px]">{a.indicador}</td>
              <td className="text-right">{canTasks && <TaskConfirm title={a.acao} days={a.prazo_dias} area={a.area} councilId={c.id} label="Tarefa" description={`Plano do Conselho: ${c.problem}.${a.responsavel_sugerido ? ` Responsável sugerido: ${a.responsavel_sugerido}.` : ""}${a.indicador ? ` Indicador: ${a.indicador}.` : ""}`} />}</td></tr>)}</tbody></table>}
        </Section>
        <Section n={9} title="Indicadores de acompanhamento">
          {r.indicadores.length === 0 ? empty : <table className="w-full"><thead><tr className="text-left text-[12px] text-muted"><th className="py-1 font-normal">Indicador</th><th className="font-normal">Atual</th><th className="font-normal">Meta</th><th className="font-normal">Frequência</th><th className="font-normal">Fonte</th></tr></thead>
            <tbody>{r.indicadores.map((k, i) => <tr key={i} className="border-t border-border"><td className="py-1">{k.nome}</td><td className="tabular">{k.atual}</td><td className="tabular">{k.meta}</td><td>{k.frequencia}</td><td>{k.fonte}</td></tr>)}</tbody></table>}
        </Section>
        {(r.divergencias.length > 0 || r.lacunas_de_dados.length > 0) && <div className="grid gap-3 lg:grid-cols-2">
          {r.divergencias.length > 0 && <Card><CardHeader><CardTitle>Divergências e premissas questionadas</CardTitle></CardHeader><CardContent className="pt-1 text-[13px]"><ul className="list-disc space-y-0.5 pl-5">{r.divergencias.map((d, i) => <li key={i}>{d}</li>)}</ul></CardContent></Card>}
          {r.lacunas_de_dados.length > 0 && <Card><CardHeader><CardTitle>Dados que faltam</CardTitle></CardHeader><CardContent className="pt-1 text-[13px]"><ul className="list-disc space-y-0.5 pl-5">{r.lacunas_de_dados.map((d, i) => <li key={i}>{d}</li>)}</ul></CardContent></Card>}
        </div>}
      </>)}
    </div>
  );
}
