import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatBRL, toNumber } from "@/lib/format";
import { AUTO_SEGMENTS, matchSegment, RFM_SEGMENTS, type SegmentRules } from "@/lib/crm";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { loadCrmOptions, loadCustomerStats } from "@/modules/crm/queries";
import { SegmentActions, NewSegmentButton } from "@/modules/crm/ui/segments";

export const metadata: Metadata = { title: "Segmentos e RFM" };

export default async function SegmentsPage() {
  const s = await getSession();
  const [rows, options] = await Promise.all([loadCustomerStats(s.org.id), loadCrmOptions(s.org.id)]);
  if (!rows) return <EmptyState title="Não foi possível carregar os segmentos" />;
  const buyers = rows.filter((r) => r.orders > 0);
  const auto = Object.entries(AUTO_SEGMENTS).map(([k, v]) => { const m = rows.filter((r) => r.segments.includes(k)); return { k, ...v, n: m.length, consent: m.filter((r) => r.marketing_consent).length, value: m.reduce((a, r) => a + toNumber(r.total_spent), 0) }; });
  const custom = options.segments.map((sg) => { const m = rows.filter((r) => matchSegment(r, sg.rules as SegmentRules)); return { ...sg, n: m.length, consent: m.filter((r) => r.marketing_consent).length }; });
  const grid = [5, 4, 3, 2, 1].map((r) => [1, 2, 3, 4, 5].map((f) => buyers.filter((b) => b.r_score === r && b.f_score === f).length));
  const max = Math.max(1, ...grid.flat());
  const canEdit = can(s.permissions, "crm", "edit") || can(s.permissions, "crm", "create");
  return (
    <div className="grid gap-3">
      <div className="grid gap-3 lg:grid-cols-2">
        <Card><CardHeader><div><CardTitle>Segmentos automáticos</CardTitle><CardDescription>Recalculados a cada visita com as regras da aba Regras.</CardDescription></div></CardHeader>
          <CardContent className="pt-2"><table className="w-full text-[13px]"><thead className="text-left text-[12px] text-muted"><tr><th className="py-1.5 font-medium">Segmento</th><th className="py-1.5 text-right font-medium">Clientes</th><th className="py-1.5 text-right font-medium">Aceitam ofertas</th><th className="py-1.5 text-right font-medium">Receita total</th></tr></thead>
            <tbody className="divide-y divide-border">{auto.map((a) => <tr key={a.k}><td className="py-2"><Link href={`/clientes/lista?seg=${a.k}`} className="font-medium hover:underline">{a.l}</Link><div className="text-[11px] text-muted">{a.d}</div></td>
              <td className="py-2 text-right tabular">{a.n}</td><td className="py-2 text-right tabular">{a.consent}</td><td className="py-2 text-right tabular">{formatBRL(a.value)}</td></tr>)}</tbody></table></CardContent></Card>
        <Card><CardHeader><div><CardTitle>Matriz RFM (recência × frequência)</CardTitle><CardDescription>{buyers.length} clientes com compra. Notas de 1 a 5 em quintis; canto superior direito = melhores clientes.</CardDescription></div></CardHeader>
          <CardContent className="pt-2">{buyers.length === 0 ? <p className="text-[13px] text-muted">Sem compras vinculadas a clientes.</p> : (
            <table className="mx-auto text-[12px]"><tbody>{grid.map((row, i) => <tr key={i}><th className="pr-2 text-right font-normal text-muted">R{5 - i}</th>
              {row.map((n, j) => <td key={j} className="p-0.5"><div className="flex size-12 items-center justify-center rounded-md border border-border tabular" style={{ background: n ? `color-mix(in oklab, var(--color-primary) ${Math.round(12 + (70 * n) / max)}%, transparent)` : undefined }} title={`Recência ${5 - i}, frequência ${j + 1}: ${n} cliente(s)`}>{n || ""}</div></td>)}</tr>)}
              <tr><td /><>{[1, 2, 3, 4, 5].map((f) => <td key={f} className="pt-1 text-center text-muted">F{f}</td>)}</></tr></tbody></table>)}
            <ul className="mt-3 grid gap-1 text-[12px] text-muted sm:grid-cols-2">{Object.entries(RFM_SEGMENTS).slice(0, 8).map(([k, v]) => <li key={k}><Link href={`/clientes/lista?rfm=${encodeURIComponent(k)}`} className="font-medium text-foreground hover:underline">{k}</Link>: {v.acao}</li>)}</ul>
          </CardContent></Card>
      </div>
      <Card><CardHeader><div><CardTitle>Segmentos personalizados</CardTitle><CardDescription>Combine marca, tamanho, categoria, cidade, faixa de gasto, compras, dias sem comprar, RFM e consentimento. Use no Marketing exportando o público consentido.</CardDescription></div>
        {canEdit && <NewSegmentButton options={options} />}</CardHeader>
        <CardContent className="pt-2">{custom.length === 0 ? <p className="text-[13px] text-muted">Nenhum segmento salvo.</p> : (
          <ul className="divide-y divide-border">{custom.map((c) => <li key={c.id} className="flex flex-wrap items-center gap-3 py-2 text-[13px]">
            <Link href={`/clientes/lista?segmento=${c.id}`} className="flex-1 font-medium hover:underline">{c.name}{c.description && <span className="block text-[12px] font-normal text-muted">{c.description}</span>}</Link>
            <span className="tabular text-muted">{c.n} clientes · {c.consent} aceitam ofertas</span>
            {canEdit && <SegmentActions segment={c} options={options} />}</li>)}</ul>)}</CardContent></Card>
    </div>
  );
}
