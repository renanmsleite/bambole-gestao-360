import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { isSimKind, normalizeInputs, simulate, SIMULATORS } from "@/lib/partners/simulators";
import { requirePartner } from "@/modules/socios/access";
import { DeleteButton, NewSimulation } from "@/modules/socios/ui/controls";

export const metadata: Metadata = { title: "Expansão" };

export default async function ExpansionPage() {
  const s = await requirePartner();
  const supabase = await createClient();
  const { data } = await supabase.from("expansion_simulations").select("id, kind, title, inputs, notes, updated_at").eq("org_id", s.org.id).order("updated_at", { ascending: false });
  const rows = (data ?? []).filter((r) => isSimKind(r.kind));
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-3xl text-[13px] text-muted">Simuladores com cenários pessimista, base e otimista e premissas editáveis: ampliação da loja, contratação, nova unidade, estoque, marketing, e-commerce e financiamento. Para a margem de contribuição e a geração de caixa atuais, consulte o Painel e o DRE.</p>
        <NewSimulation />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Object.entries(SIMULATORS).map(([k, v]) => <Card key={k}><CardContent className="py-3"><p className="font-medium">{v.label}</p><p className="mt-0.5 text-[12px] text-muted">{v.description}</p></CardContent></Card>)}
      </div>
      <Card><CardHeader><CardTitle>Simulações salvas</CardTitle></CardHeader>
        <CardContent className="pt-1 text-[13px]">
          {rows.length === 0 ? <p className="text-muted">Nenhuma simulação ainda.</p> : (
            <table className="w-full"><thead><tr className="text-left text-[12px] text-muted"><th className="py-1 font-normal">Simulação</th><th className="font-normal">Tipo</th><th className="text-right font-normal">Resultado mensal (base)</th><th className="font-normal">Payback (pess. / base / otim.)</th><th className="font-normal">Atualizada</th><th /></tr></thead>
              <tbody>{rows.map((r) => { const kind = r.kind as keyof typeof SIMULATORS; const res = simulate(kind, normalizeInputs(kind, r.inputs)); const pb = (x: number | null) => (x === null ? "—" : `${x}m`); return (
                <tr key={r.id} className="border-t border-border"><td className="py-1.5"><Link href={`/socios/expansao/${r.id}`} className="font-medium underline">{r.title}</Link></td><td>{SIMULATORS[kind].label}</td>
                  <td className="text-right tabular">{kind === "financiamento" ? `parcela ${formatBRL(res.base.parcela)}` : formatBRL(res.base.resultado_mensal_maduro)}</td>
                  <td className="tabular">{kind === "financiamento" ? `${res.base.cabe ? "cabe" : "não cabe"} no limite` : `${pb(res.pessimista.payback)} / ${pb(res.base.payback)} / ${pb(res.otimista.payback)}`}</td>
                  <td>{formatDate(r.updated_at)}</td><td className="text-right"><DeleteButton kind="simulation" id={r.id} what="a simulação" /></td></tr>); })}</tbody></table>)}
        </CardContent></Card>
    </div>
  );
}
