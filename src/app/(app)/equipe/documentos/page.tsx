import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDate, todayISO } from "@/lib/format";
import { addDaysISO, DOC_CATEGORY } from "@/lib/people";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { loadEmployees, nameOf } from "@/modules/equipe/queries";
import { DeleteDocument, DocumentLink } from "@/modules/equipe/ui/controls";

export const metadata: Metadata = { title: "Documentos da equipe" };
type D = { id: string; employee_id: string; category: string; title: string; storage_path: string; confidential: boolean; visible_to_employee: boolean; expires_on: string | null; created_at: string };

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ categoria?: string }> }) {
  const sp = await searchParams;
  const s = await getSession();
  const supabase = await createClient();
  const today = todayISO(), P = s.permissions;
  let q = supabase.from("employee_documents").select("id, employee_id, category, title, storage_path, confidential, visible_to_employee, expires_on, created_at").eq("org_id", s.org.id).order("created_at", { ascending: false }).limit(500);
  if (sp.categoria && DOC_CATEGORY[sp.categoria]) q = q.eq("category", sp.categoria);
  const [emps, docs] = await Promise.all([loadEmployees(s.org.id, true), q]);
  const byId = new Map(emps.map((e) => [e.id, e]));
  const rows = (docs.data ?? []) as D[];
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
        <p className="text-muted">{can(P, "equipe.dados_pessoais") ? "Todos os documentos da equipe." : can(P, "equipe.gestao") ? "Você vê os documentos não confidenciais e os seus." : "Você vê os documentos liberados para você."} Para anexar, abra a ficha do colaborador.</p>
        <form className="flex gap-1"><select name="categoria" defaultValue={sp.categoria ?? ""} aria-label="Categoria" className="h-8 rounded-md border border-border bg-surface px-2"><option value="">Todas as categorias</option>
          {Object.entries(DOC_CATEGORY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><button className="rounded-md border border-border px-2">Filtrar</button></form>
      </div>
      {rows.length === 0 ? <EmptyState title="Nenhum documento" description="Os documentos são anexados na ficha de cada colaborador e guardados em área privada." /> : (
        <Card><CardContent className="overflow-x-auto p-0"><table className="w-full text-[13px]"><thead className="border-b border-border text-left text-[12px] text-muted"><tr>
          <th className="px-3 py-2">Documento</th><th className="px-3 py-2">Colaborador</th><th className="px-3 py-2">Categoria</th><th className="px-3 py-2">Acesso</th><th className="px-3 py-2">Validade</th><th /></tr></thead>
          <tbody className="divide-y divide-border">{rows.map((d) => { const e = byId.get(d.employee_id); return (
            <tr key={d.id}><td className="px-3 py-2">{d.title}<span className="block text-[11px] text-muted">enviado em {formatDate(d.created_at)}</span></td>
              <td className="px-3 py-2">{e ? <Link href={`/equipe/colaboradores/${e.id}`} className="hover:underline">{nameOf(e)}</Link> : "—"}</td><td className="px-3 py-2">{DOC_CATEGORY[d.category]}</td>
              <td className="px-3 py-2 text-[12px]">{d.confidential ? "Confidencial" : "Gestão"}{d.visible_to_employee ? " + titular" : ""}</td>
              <td className={`px-3 py-2 ${d.expires_on && d.expires_on < today ? "text-danger" : d.expires_on && d.expires_on <= addDaysISO(today, 30) ? "text-warning" : ""}`}>{d.expires_on ? formatDate(d.expires_on) : "—"}</td>
              <td className="px-3 py-2 text-right"><span className="inline-flex"><DocumentLink path={d.storage_path} label={d.title} />{can(P, "equipe.dados_pessoais", "delete") && <DeleteDocument id={d.id} path={d.storage_path} />}</span></td></tr>); })}</tbody></table></CardContent></Card>)}
      <p className="text-[11px] text-muted">Os arquivos ficam num armazenamento privado separado dos demais anexos; cada download gera um link temporário de 60 segundos, liberado só se você tiver acesso àquele documento. Atestados, advertências, identificação e desligamento são sempre confidenciais.</p>
    </div>
  );
}
