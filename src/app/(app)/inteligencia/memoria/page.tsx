import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate, todayISO } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { KNOWLEDGE_LABEL, type KnowledgeCategory } from "@/lib/intelligence/specialists";
import { DeleteKnowledge, KnowledgeForm } from "@/modules/inteligencia/ui/controls";

export const metadata: Metadata = { title: "Memória empresarial" };

export default async function MemoryPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const s = await getSession();
  const q = ((await searchParams).q ?? "").trim();
  const supabase = await createClient();
  let query = supabase.from("knowledge_entries").select("id, category, title, content, tags, source, valid_until, status, restricted, updated_at").eq("org_id", s.org.id);
  if (q) query = query.or(`title.ilike.%${q.replace(/[%,()]/g, " ")}%,content.ilike.%${q.replace(/[%,()]/g, " ")}%`);
  const { data } = await query.order("category").order("updated_at", { ascending: false });
  const rows = data ?? [], today = todayISO();
  const canCreate = can(s.permissions, "ia.memoria", "create"), canEdit = can(s.permissions, "ia.memoria", "edit"), canDel = can(s.permissions, "ia.memoria", "delete");
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-3xl text-[13px] text-muted">O que a Bambolê já decidiu e sabe sobre si mesma. Os especialistas consultam os registros ativos e dentro da validade; os desatualizados ficam guardados, mas a IA os ignora. Decisões do Diário dos Sócios e metas estratégicas são lidas direto do Espaço dos Sócios por quem tem acesso.</p>
        <div className="flex items-center gap-2"><form><input name="q" defaultValue={q} placeholder="Buscar na memória" aria-label="Buscar na memória" className="h-8 rounded-md border border-border bg-surface px-2 text-[13px]" /></form>{canCreate && <KnowledgeForm />}</div>
      </div>
      {(Object.keys(KNOWLEDGE_LABEL) as KnowledgeCategory[]).map((cat) => { const list = rows.filter((r) => r.category === cat); if (q && list.length === 0) return null; return (
        <Card key={cat}><CardHeader><CardTitle>{KNOWLEDGE_LABEL[cat]}</CardTitle>{canCreate && <KnowledgeForm category={cat} />}</CardHeader>
          <CardContent className="grid gap-2 pt-1 text-[13px]">
            {list.length === 0 ? <p className="text-muted">Nada registrado.</p> : list.map((k) => { const expired = k.valid_until && k.valid_until < today; return (
              <div key={k.id} className={`flex items-start justify-between gap-2 border-t border-border pt-2 first:border-0 first:pt-0 ${k.status !== "ativo" || expired ? "opacity-60" : ""}`}>
                <div className="min-w-0"><p className="font-medium">{k.title}{k.status !== "ativo" && <Badge className="ml-2">Desatualizado</Badge>}{expired && <Badge variant="warning" className="ml-2">Vencido</Badge>}{k.restricted && <Badge variant="outline" className="ml-2">Restrito</Badge>}</p>
                  <p className="mt-0.5 whitespace-pre-line">{k.content}</p>
                  <p className="mt-0.5 text-[11px] text-muted">Atualizado em {formatDate(String(k.updated_at).slice(0, 10))}{k.source ? ` · ${k.source}` : ""}{k.valid_until ? ` · válido até ${formatDate(k.valid_until)}` : ""}{(k.tags ?? []).length ? ` · ${(k.tags as string[]).map((t) => `#${t}`).join(" ")}` : ""}</p></div>
                <div className="flex shrink-0">{canEdit && <KnowledgeForm row={k} />}{canDel && <DeleteKnowledge id={k.id} />}</div>
              </div>); })}
          </CardContent></Card>); })}
    </div>
  );
}
