import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePartner } from "@/modules/socios/access";
import { SWOT } from "@/modules/socios/fields";
import { DeleteButton, SocForm } from "@/modules/socios/ui/controls";

export const metadata: Metadata = { title: "Análise SWOT" };
const HINT: Record<string, string> = { forca: "Interno · o que a Bambolê faz bem", fraqueza: "Interno · o que limita a empresa", oportunidade: "Externo · o que o mercado oferece", ameaca: "Externo · o que pode prejudicar" };

export default async function SwotPage({ searchParams }: { searchParams: Promise<{ analise?: string }> }) {
  const s = await requirePartner();
  const supabase = await createClient();
  const { data } = await supabase.from("swot_items").select("id, quadrant, text, impact, analysis, created_at").eq("org_id", s.org.id).order("impact", { ascending: false }).order("created_at");
  const all = data ?? [];
  const analyses = [...new Set(all.map((i) => i.analysis))];
  const current = (await searchParams).analise ?? analyses[0] ?? "Atual";
  const items = all.filter((i) => i.analysis === current);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5 text-[12px]">{analyses.length > 1 && analyses.map((a) => <Link key={a} href={`?analise=${encodeURIComponent(a)}`} className={`rounded-full border px-2.5 py-1 ${a === current ? "border-primary" : "border-border"}`}>{a}</Link>)}
          {analyses.length <= 1 && <span className="text-muted">Análise: {current}</span>}</div>
        <SocForm kind="swot" variant="default" defaults={{ quadrant: "forca", impact: "3", analysis: current }} />
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {Object.entries(SWOT).map(([q, label]) => { const list = items.filter((i) => i.quadrant === q); return (
          <Card key={q}><CardHeader><CardTitle>{label} <span className="ml-1 text-[12px] font-normal text-muted">{HINT[q]}</span></CardTitle></CardHeader>
            <CardContent className="grid gap-1 pt-1 text-[13px]">
              {list.length === 0 ? <p className="text-muted">Nenhum item.</p> : list.map((i) => <div key={i.id} className="flex items-start justify-between gap-2 border-t border-border pt-1 first:border-0 first:pt-0">
                <span className="whitespace-pre-line">{i.text} <span className="text-[11px] text-muted">· impacto {i.impact}</span></span>
                <span className="flex shrink-0"><SocForm kind="swot" edit row={{ ...i, impact: String(i.impact) }} /><DeleteButton kind="swot" id={i.id} what="o item" /></span></div>)}
            </CardContent></Card>); })}
      </div>
      <p className="text-[12px] text-muted">Use as forças para aproveitar oportunidades e transforme fraquezas e ameaças de maior impacto em planos de ação.</p>
    </div>
  );
}
