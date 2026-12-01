import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { categoryFields } from "@/modules/ecommerce/fields";
import { EcomFormButton } from "@/modules/ecommerce/ui/form";
import { DeleteButton, SimpleAction, SyncButton } from "@/modules/ecommerce/ui/controls";

export const metadata: Metadata = { title: "Categorias" };
type C = { id: string; name: string; slug: string; parent_id: string | null; position: number; active: boolean; tray_category_id: string | null; seo_title: string | null; meta_description: string | null; description: string | null };

export default async function CategoriesPage() {
  const s = await getSession();
  const supabase = await createClient();
  const [cats, counts, conn] = await Promise.all([
    supabase.from("ecommerce_categories").select("id, name, slug, parent_id, position, active, tray_category_id, seo_title, meta_description, description").eq("org_id", s.org.id).order("position").order("name"),
    supabase.from("ecommerce_products").select("category_id").eq("org_id", s.org.id), supabase.from("ecommerce_connections").select("status").eq("org_id", s.org.id).maybeSingle()]);
  const rows = (cats.data ?? []) as C[];
  const n = new Map<string, number>(); for (const c of counts.data ?? []) if (c.category_id) n.set(c.category_id, (n.get(c.category_id) ?? 0) + 1);
  const P = s.permissions, edit = can(P, "ecommerce", "edit");
  const fields = categoryFields(rows.map((c) => [c.id, c.name]));
  const tree = rows.filter((c) => !c.parent_id);
  const children = (id: string) => rows.filter((c) => c.parent_id === id);
  const Row = ({ c, depth }: { c: C; depth: number }) => (<>
    <tr className={c.active ? "" : "opacity-60"}><td className="px-3 py-2" style={{ paddingLeft: 12 + depth * 20 }}>{depth ? "↳ " : ""}{c.name}</td><td className="px-3 py-2 text-muted">/{c.slug}</td>
      <td className="px-3 py-2 tabular">{n.get(c.id) ?? 0}</td><td className="px-3 py-2 text-[12px]">{c.tray_category_id ? `#${c.tray_category_id}` : <span className="text-muted">—</span>}</td>
      <td className="px-3 py-2">{!c.active && <Badge variant="outline">inativa</Badge>}</td>
      <td className="px-3 py-2 text-right">{edit && <EcomFormButton action="category" title="Editar categoria" fields={fields} row={c as unknown as Record<string, unknown> & { id: string }} trigger={<Button size="sm" variant="ghost">Editar</Button>} />}
        {can(P, "ecommerce", "delete") && <DeleteButton kind="category" id={c.id} what={`a categoria ${c.name}`} />}</td></tr>
    {children(c.id).map((x) => <Row key={x.id} c={x} depth={depth + 1} />)}</>);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap justify-end gap-2">
        {can(P, "ecommerce.integracoes", "edit") && <SyncButton kind="categorias" label="Importar da Tray" disabled={conn.data?.status !== "conectado"} />}
        {edit && rows.length === 0 && <SimpleAction action="siteCategories" label="Criar as categorias do menu do site" />}
        {edit && <EcomFormButton action="category" title="Nova categoria" fields={fields} defaults={{ active: true, position: rows.length }} trigger={<Button size="sm">Nova categoria</Button>} />}
      </div>
      {rows.length === 0 ? <EmptyState title="Nenhuma categoria" description="O menu atual do site tem: Bebê, Menina, Menino, Futebol, Saída Maternidade, Acessórios, Brinquedos e Unissex. Crie a partir dele ou importe da Tray." /> : (
        <Card><CardContent className="overflow-x-auto p-0"><table className="w-full text-[13px]"><thead className="border-b border-border text-left text-[12px] text-muted"><tr>
          <th className="px-3 py-2">Categoria</th><th className="px-3 py-2">URL</th><th className="px-3 py-2">Anúncios</th><th className="px-3 py-2">Tray</th><th /><th /></tr></thead>
          <tbody className="divide-y divide-border">{tree.map((c) => <Row key={c.id} c={c} depth={0} />)}</tbody></table></CardContent></Card>)}
    </div>
  );
}
