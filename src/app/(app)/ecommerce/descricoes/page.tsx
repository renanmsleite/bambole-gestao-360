import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { unsupportedClaims } from "@/lib/ecommerce/content";
import { loadListings } from "@/modules/ecommerce/queries";

export const metadata: Metadata = { title: "Descrições" };

export default async function DescriptionsPage({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const sp = await searchParams;
  const s = await getSession();
  const listings = await loadListings(s.org.id);
  const rows = listings.map((l) => ({ l, len: l.description?.length ?? 0, tech: l.description ? unsupportedClaims(l.description, {}).length : 0 }))
    .filter((r) => sp.f === "faltando" ? r.len < 120 : sp.f === "tecnico" ? r.tech > 0 : true).sort((a, b) => a.len - b.len);
  if (!listings.length) return <EmptyState title="Nenhum anúncio" description="Crie os anúncios em Produtos." />;
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2 text-[12px]">{[["", "Todos"], ["faltando", "Curtas ou ausentes"], ["tecnico", "Com informação técnica para conferir"]].map(([k, l]) => (
        <Link key={k} href={k ? `?f=${k}` : "?"} className={`rounded-full border px-3 py-1 ${(sp.f ?? "") === k ? "border-primary bg-primary/10" : "border-border"}`}>{l}</Link>))}</div>
      <Card><CardContent className="overflow-x-auto p-0"><table className="w-full text-[13px]"><thead className="border-b border-border text-left text-[12px] text-muted"><tr>
        <th className="px-3 py-2">Anúncio</th><th className="px-3 py-2">Descrição</th><th className="px-3 py-2">Caracteres</th><th className="px-3 py-2">Características</th><th className="px-3 py-2">Conferir</th><th /></tr></thead>
        <tbody className="divide-y divide-border">{rows.map(({ l, len, tech }) => (
          <tr key={l.id}><td className="px-3 py-2 font-medium">{l.title}</td><td className="max-w-md px-3 py-2"><span className="line-clamp-2 text-[12px] text-muted">{l.description ?? "—"}</span></td>
            <td className={`px-3 py-2 tabular ${len < 120 ? "text-warning" : ""}`}>{len}</td><td className="px-3 py-2 tabular">{l.features.length}</td>
            <td className="px-3 py-2 text-[12px]">{tech ? <span className="text-warning">menciona tecido, composição ou medida — confirme na etiqueta</span> : "—"}</td>
            <td className="px-3 py-2"><Link href={`/ecommerce/produtos/${l.id}`} className="text-[12px] underline">editar ou gerar</Link></td></tr>))}</tbody></table></CardContent></Card>
      <p className="text-[11px] text-muted">A coluna “Conferir” aponta descrições que citam tecido, composição, medidas ou percentuais. Elas não são apagadas: só confirme se a informação está na etiqueta ou no cadastro. O assistente com IA nunca escreve esse tipo de dado sem fonte cadastrada.</p>
    </div>
  );
}
