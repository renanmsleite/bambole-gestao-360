import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, todayISO } from "@/lib/format";
import { TASK_KINDS } from "@/lib/crm";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { consentMap } from "@/modules/crm/tasks";
import { ContactButton } from "@/modules/crm/ui/contact";
import { OppTaskButton } from "@/modules/crm/ui/opp-task";

export const metadata: Metadata = { title: "Oportunidades" };
type Product = { id: string; nome: string; sku: string | null; tamanho: string | null; preco: number | null; qtd: number; novidade?: boolean; desconto_maximo_pct?: number };
type Opp = { customer_id: string; name: string; phone: string | null; marketing_consent: boolean; days_since: number; orders: number; total_spent: number; rfm_segment: string; kind: string; reason: string;
  priority: number; produtos: Product[] | null; tem_tarefa: boolean };
const ORDER = ["recompra", "reativacao", "upgrade", "novidades", "oferta", "fidelizacao", "complementar"];

export default async function OpportunitiesPage({ searchParams }: { searchParams: Promise<{ tipo?: string }> }) {
  const { tipo } = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_crm_opportunities", { p_org: s.org.id, p_limit: 500 });
  if (error || !data) return <EmptyState title="Não foi possível calcular as oportunidades" description="Tente novamente em instantes." />;
  const d = data as { estoque_disponivel: boolean | null; oportunidades: Opp[] };
  const all = d.oportunidades, list = tipo ? all.filter((o) => o.kind === tipo) : all;
  const counts = Object.fromEntries(ORDER.map((k) => [k, all.filter((o) => o.kind === k).length]));
  const consents = await consentMap([...new Set(list.slice(0, 200).map((o) => o.customer_id))]);
  const ai = Boolean(process.env.ANTHROPIC_API_KEY), canAct = can(s.permissions, "crm", "create");
  return (
    <div className="grid gap-3">
      {d.estoque_disponivel === null && <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-[13px]">Sem acesso ao estoque: oportunidades de novidades, ofertas e upgrade não podem ser cruzadas com produtos.</p>}
      {d.estoque_disponivel === false && <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-[13px]">Nenhum produto com estoque registrado. Recompra e reativação aparecem, mas sem sugestão de peças; novidades e ofertas dependem do estoque cadastrado.</p>}
      <div className="flex flex-wrap gap-1.5">
        <Link href="/clientes/oportunidades" className={`rounded-full border px-3 py-1 text-[12px] ${!tipo ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>Todas ({all.length})</Link>
        {ORDER.map((k) => <Link key={k} href={`/clientes/oportunidades?tipo=${k}`} className={`rounded-full border px-3 py-1 text-[12px] ${tipo === k ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{TASK_KINDS[k]} ({counts[k]})</Link>)}
      </div>
      <Card><CardHeader><div><CardTitle>{tipo ? TASK_KINDS[tipo] : "Todas as oportunidades"}</CardTitle>
        <CardDescription>Calculadas agora a partir das compras, preferências e estoque real. Ofertas só com margem acima do mínimo configurado no Marketing.</CardDescription></div></CardHeader>
        <CardContent className="pt-0">{list.length === 0 ? <p className="py-4 text-[13px] text-muted">Nenhuma oportunidade {tipo ? "deste tipo " : ""}pelas regras atuais. Elas surgem com vendas vinculadas a clientes.</p> : (
          <ul className="divide-y divide-border">{list.slice(0, 200).map((o, i) => (
            <li key={o.customer_id + o.kind + i} className="flex flex-wrap items-start gap-3 py-3 text-[13px]">
              <div className="min-w-60 flex-1">
                <div className="flex flex-wrap items-center gap-2"><Link href={`/clientes/${o.customer_id}`} className="font-medium hover:underline">{o.name}</Link><Badge variant="outline">{TASK_KINDS[o.kind]}</Badge>
                  <span className="text-[12px] text-muted">{o.orders} compra(s) · {formatBRL(o.total_spent)} · {o.rfm_segment}</span>
                  {!o.marketing_consent && <Badge variant="danger">sem consentimento</Badge>}{o.tem_tarefa && <Badge variant="warning">já na fila</Badge>}</div>
                <p className="text-muted">{o.reason}</p>
                {o.produtos && o.produtos.length > 0 && <p className="text-[12px] text-subtle">Em estoque: {o.produtos.map((p) => `${p.nome}${p.tamanho ? ` (${p.tamanho})` : ""}${p.preco ? ` ${formatBRL(p.preco)}` : ""} · ${p.qtd} un.${p.novidade ? " · novidade" : ""}${p.desconto_maximo_pct !== undefined ? ` · desconto até ${String(p.desconto_maximo_pct).replace(".", ",")}%` : ""}`).join("; ")}</p>}
              </div>
              {canAct && <div className="flex gap-1">
                <ContactButton customer={{ id: o.customer_id, name: o.name, phone: o.phone, consent: consents[o.customer_id] ?? null }} kind={o.kind} store={s.org.name} aiEnabled={ai} label="Contatar" products={o.produtos ?? []} />
                {!o.tem_tarefa && <OppTaskButton customerId={o.customer_id} kind={o.kind} reason={o.reason} today={todayISO()} />}</div>}
            </li>))}</ul>)}
          {list.length > 200 && <p className="pt-2 text-[12px] text-muted">Mostrando 200 de {list.length}.</p>}
        </CardContent></Card>
    </div>
  );
}
