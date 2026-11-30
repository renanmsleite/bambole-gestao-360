"use client";
import * as React from "react";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDate, todayISO } from "@/lib/format";
import { MkFormDialog, type FieldDef } from "./mk-form";
import { DeleteButton } from "./status-actions";

const POS: Record<string, string> = { popular: "Popular", intermediario: "Intermediário", premium: "Premium" };
const KIND: Record<string, string> = { promocao: "Promoção", lancamento: "Lançamento", conteudo: "Conteúdo", preco: "Preço", evento: "Evento", outro: "Outro" };
const compFields: FieldDef[] = [
  { name: "name", label: "Nome" }, { name: "instagram", label: "Instagram" }, { name: "website", label: "Site" }, { name: "city", label: "Cidade" },
  { name: "price_positioning", label: "Posicionamento de preço", type: "select", options: Object.entries(POS), allowEmpty: true },
  { name: "strengths", label: "Pontos fortes", type: "textarea", rows: 2 }, { name: "weaknesses", label: "Pontos fracos", type: "textarea", rows: 2 }, { name: "notes", label: "Observações", type: "textarea", rows: 2 },
];
const obsFields = (competitors: [string, string][]): FieldDef[] => [
  { name: "competitor_id", label: "Concorrente", type: "select", options: competitors }, { name: "observed_on", label: "Data", type: "date" },
  { name: "kind", label: "Tipo", type: "select", options: Object.entries(KIND) }, { name: "valid_until", label: "Válido até", type: "date", hint: "Para promoções: depois disso deixa de ser referência atual." },
  { name: "description", label: "O que foi observado", type: "textarea", rows: 3 }, { name: "url", label: "Link", span: 2 },
];
export interface CompRow { id: string; name: string; instagram: string | null; website: string | null; city: string | null; price_positioning: string | null; strengths: string | null; weaknesses: string | null; notes: string | null }
export interface ObsRow { id: string; competitor_id: string; observed_on: string; kind: string; description: string; url: string | null; valid_until: string | null }

export function CompetitorsView({ comps, obs, canCreate, canEdit }: { comps: CompRow[]; obs: ObsRow[]; canCreate: boolean; canEdit: boolean }) {
  const [form, setForm] = React.useState<{ kind: "comp" | "obs"; row?: object | null; defaults?: Record<string, unknown> } | null>(null);
  const today = todayISO();
  const name = new Map(comps.map((c) => [c.id, c.name]));
  return (
    <div className="grid gap-3 lg:grid-cols-[1fr_420px]">
      <div>
        <div className="mb-2 flex justify-end">{canCreate && <Button size="sm" onClick={() => setForm({ kind: "comp", row: null })}><Plus />Novo concorrente</Button>}</div>
        {comps.length === 0 ? <EmptyState compact title="Nenhum concorrente mapeado" description="Mapeie as lojas infantis da região e o que fazem nas redes." /> : (
          <div className="grid gap-3 md:grid-cols-2">{comps.map((c) => (
            <div key={c.id} className="rounded-lg border border-border bg-surface p-4 text-[13px]">
              <div className="flex items-start justify-between gap-2"><div><p className="font-medium">{c.name}</p><p className="text-muted">{[c.instagram, c.city].filter(Boolean).join(" · ") || "—"}</p></div>
                <div className="flex items-center">{c.price_positioning && <Badge variant="outline">{POS[c.price_positioning]}</Badge>}
                  {canEdit && <Button variant="ghost" size="icon" className="size-8" aria-label="Editar" onClick={() => setForm({ kind: "comp", row: c })}><Pencil /></Button>}
                  {canEdit && <DeleteButton entity="competitors" id={c.id} label="concorrente" />}</div></div>
              {c.strengths && <p className="mt-2"><span className="text-muted">Fortes: </span>{c.strengths}</p>}
              {c.weaknesses && <p className="mt-1"><span className="text-muted">Fracos: </span>{c.weaknesses}</p>}
              {c.website && <a href={c.website} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-[12px] underline">site</a>}
            </div>))}</div>
        )}
      </div>
      <div>
        <div className="mb-2 flex items-center justify-between"><p className="text-sm font-medium">Observações</p>
          {canCreate && comps.length > 0 && <Button size="sm" variant="outline" onClick={() => setForm({ kind: "obs", row: null, defaults: { observed_on: today, kind: "promocao" } })}><Plus />Registrar</Button>}</div>
        {obs.length === 0 ? <p className="text-[13px] text-muted">Nenhuma observação registrada.</p> : (
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface">{obs.map((o) => {
            const expired = o.valid_until && o.valid_until < today;
            return (<li key={o.id} className="px-3 py-2 text-[13px]">
              <div className="flex items-center gap-2"><span className="tabular text-muted">{formatDate(o.observed_on)}</span><span className="flex-1 font-medium">{name.get(o.competitor_id)}</span>
                <Badge variant="outline">{KIND[o.kind]}</Badge>{expired && <Badge variant="default">Encerrada</Badge>}{canEdit && <DeleteButton entity="competitor_observations" id={o.id} label="observação" />}</div>
              <p className={`mt-0.5 ${expired ? "text-subtle" : ""}`}>{o.description}</p>
              <p className="text-[12px] text-muted">{o.valid_until ? `válida até ${formatDate(o.valid_until)}` : ""}{o.url && <> · <a href={o.url} target="_blank" rel="noopener noreferrer" className="underline">link</a></>}</p>
            </li>);
          })}</ul>
        )}
      </div>
      <MkFormDialog entity={form?.kind === "obs" ? "competitor_observations" : "competitors"} title={form?.kind === "obs" ? "Observação" : "Concorrente"}
        fields={form?.kind === "obs" ? obsFields(comps.map((c) => [c.id, c.name])) : compFields} row={form?.row as never} defaults={form?.defaults}
        open={form !== null} onOpenChange={(o) => !o && setForm(null)} />
    </div>
  );
}
