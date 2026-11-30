import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, todayISO } from "@/lib/format";
import { LOST_REASONS, STAGES } from "@/lib/whatsapp";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Kpi } from "@/modules/central/kpi";

export const metadata: Metadata = { title: "WhatsApp" };
type D = {
  atendimentos: number; por_origem: { api: number; manual: number }; tempo_medio_resposta_min: number | null; dentro_da_meta_pct: number | null; medidos: number;
  concluidas: number; perdidas: number; conversao_pct: number | null; conversao_total_pct: number | null; vendas_whatsapp: { quantidade: number; valor: number } | null;
  valor_em_negociacao: number; pendentes: number; sem_responsavel: number; abertos: number; funil: Record<string, number> | null;
  motivos_perda: { motivo: string; n: number }[]; por_vendedor: { user_id: string | null; nome: string; atendimentos: number; vendas: number; perdidas: number; conversao_pct: number | null; resposta_min: number | null; valor_vendas: number | null }[];
};
const pct = (v: number | null) => (v === null ? "—" : `${String(v).replace(".", ",")}%`);
const mins = (v: number | null) => (v === null ? "—" : v < 60 ? `${String(v).replace(".", ",")} min` : `${(v / 60).toFixed(1).replace(".", ",")} h`);

export default async function WaDashboard({ searchParams }: { searchParams: Promise<{ dias?: string }> }) {
  const { dias } = await searchParams;
  const n = [7, 30, 90].includes(Number(dias)) ? Number(dias) : 30;
  const s = await getSession();
  const supabase = await createClient();
  const to = todayISO(), from = new Date(Date.parse(to + "T12:00:00Z") - (n - 1) * 864e5).toISOString().slice(0, 10);
  const [{ data, error }, org] = await Promise.all([supabase.rpc("get_wa_dashboard", { p_org: s.org.id, p_from: from, p_to: to }),
    supabase.from("organizations").select("wa_response_target_min").eq("id", s.org.id).single()]);
  if (error || !data) return <EmptyState title="Não foi possível carregar o painel" />;
  const d = data as D;
  const maxLost = Math.max(1, ...d.motivos_perda.map((m) => m.n));
  return (
    <div className="grid gap-3">
      <div className="flex items-center gap-1 text-[13px]">{[7, 30, 90].map((x) => <Link key={x} href={`/whatsapp?dias=${x}`} className={`rounded-full border px-3 py-1 ${x === n ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{x} dias</Link>)}</div>
      {d.atendimentos === 0 && d.abertos === 0 && <p className="rounded-md border border-border bg-surface-2 px-3 py-2 text-[13px]">Nenhum atendimento registrado ainda. Enquanto a API oficial não estiver ativa, crie os atendimentos em <Link href="/whatsapp/atendimentos" className="underline">Caixa de entrada</Link> e registre as mensagens trocadas: é isso que alimenta tempo de resposta, funil e conversão.</p>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Atendimentos no período" value={String(d.atendimentos)} hint={`${d.por_origem.api} pela API · ${d.por_origem.manual} registrados manualmente`} href="/whatsapp/atendimentos" />
        <Kpi label="Tempo médio da 1ª resposta" value={mins(d.tempo_medio_resposta_min)} hint={d.medidos ? `${pct(d.dentro_da_meta_pct)} dentro da meta de ${org.data?.wa_response_target_min ?? 15} min · ${d.medidos} medidos` : "precisa da hora da mensagem do cliente e da resposta"} />
        <Kpi label="Conversão" value={pct(d.conversao_pct)} hint={`${d.concluidas} vendas ÷ ${d.concluidas + d.perdidas} decididos · ${pct(d.conversao_total_pct)} de todos`} />
        <Kpi label="Vendas originadas no WhatsApp" value={d.vendas_whatsapp ? formatBRL(d.vendas_whatsapp.valor) : "Restrito"} hint={d.vendas_whatsapp ? `${d.vendas_whatsapp.quantidade} vendas (canal WhatsApp ou vinculadas a atendimento)` : "exige acesso ao Comercial"} />
        <Kpi label="Aguardando nossa resposta" value={String(d.pendentes)} hint={`${d.abertos} atendimentos abertos`} tone={d.pendentes ? "warning" : undefined} href="/whatsapp/atendimentos?f=pendentes" />
        <Kpi label="Sem responsável" value={String(d.sem_responsavel)} tone={d.sem_responsavel ? "warning" : undefined} href="/whatsapp/atendimentos?f=sem" />
        <Kpi label="Em negociação" value={formatBRL(d.valor_em_negociacao)} hint="valor estimado das oportunidades abertas" href="/whatsapp/funil" />
        <Kpi label="Vendas perdidas" value={String(d.perdidas)} hint={d.motivos_perda[0] ? `principal: ${LOST_REASONS[d.motivos_perda[0].motivo] ?? d.motivos_perda[0].motivo}` : undefined} />
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <Card><CardHeader><div><CardTitle>Funil</CardTitle><CardDescription>Atendimentos abertos e criados no período, por etapa.</CardDescription></div></CardHeader>
          <CardContent className="pt-2"><ul className="divide-y divide-border">{STAGES.map(([k, l]) => <li key={k} className="flex items-center justify-between py-1.5 text-[13px]">
            <Link href={`/whatsapp/atendimentos?etapa=${k}`} className="hover:underline">{l}</Link><span className="tabular">{d.funil?.[k] ?? 0}</span></li>)}</ul></CardContent></Card>
        <Card><CardHeader><div><CardTitle>Motivos de perda</CardTitle><CardDescription>Registrados ao marcar a venda como perdida.</CardDescription></div></CardHeader>
          <CardContent className="pt-2">{d.motivos_perda.length === 0 ? <p className="text-[13px] text-muted">Nenhuma venda perdida no período.</p> : (
            <ul className="grid gap-2">{d.motivos_perda.map((m) => <li key={m.motivo} className="text-[13px]"><div className="flex justify-between"><span>{LOST_REASONS[m.motivo] ?? m.motivo}</span><span className="tabular">{m.n}</span></div>
              <div className="mt-1 h-2 rounded-full bg-surface-2"><div className="h-2 rounded-full bg-danger" style={{ width: `${(100 * m.n) / maxLost}%` }} /></div></li>)}</ul>)}</CardContent></Card>
      </div>
      <Card><CardHeader><CardTitle>Desempenho por vendedor(a)</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto pt-2">{d.por_vendedor.length === 0 ? <p className="text-[13px] text-muted">Sem atendimentos no período.</p> : (
          <table className="w-full text-[13px]"><thead className="text-left text-[12px] text-muted"><tr><th className="py-1.5 font-medium">Vendedor(a)</th><th className="py-1.5 text-right font-medium">Atendimentos</th><th className="py-1.5 text-right font-medium">Vendas</th><th className="py-1.5 text-right font-medium">Perdidas</th><th className="py-1.5 text-right font-medium">Conversão</th><th className="py-1.5 text-right font-medium">1ª resposta</th><th className="py-1.5 text-right font-medium">Valor vendido</th></tr></thead>
            <tbody className="divide-y divide-border">{d.por_vendedor.map((v) => <tr key={v.user_id ?? "none"}><td className="py-2">{v.nome}</td><td className="py-2 text-right tabular">{v.atendimentos}</td><td className="py-2 text-right tabular">{v.vendas}</td>
              <td className="py-2 text-right tabular">{v.perdidas}</td><td className="py-2 text-right tabular">{pct(v.conversao_pct)}</td><td className="py-2 text-right tabular">{mins(v.resposta_min)}</td>
              <td className="py-2 text-right tabular">{v.valor_vendas === null ? "—" : formatBRL(v.valor_vendas)}</td></tr>)}</tbody></table>)}</CardContent></Card>
    </div>
  );
}
