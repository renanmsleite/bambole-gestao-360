import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { EmptyState } from "@/components/ui/empty-state";
import { parseEntryFilters, queryEntries, PAGE_SIZE } from "./queries";
import { EntriesView } from "./ui/entries-view";

export async function EntriesPage({ kind, searchParams, cardOnly }: { kind: "pagar" | "receber"; searchParams: Record<string, string | undefined>; cardOnly?: boolean }) {
  const s = await getSession();
  const f = { ...parseEntryFilters(kind, searchParams), cartao: cardOnly };
  const supabase = await createClient();
  let result;
  try {
    result = await Promise.all([
      queryEntries(s.org.id, s.unitId, f),
      supabase.from("financial_categories").select("id, name").eq("org_id", s.org.id).eq("kind", kind).order("name"),
      kind === "pagar" ? supabase.from("suppliers").select("id, name").eq("org_id", s.org.id).order("name") : Promise.resolve({ data: [] }),
    ]);
  } catch {
    return <EmptyState title="Não foi possível carregar os títulos" description="Recarregue a página. Se persistir, confira se as migrations do Financeiro foram aplicadas." />;
  }
  const [{ rows, count, totals }, cats, sups] = result;
  const P = s.permissions;
  return (
      <EntriesView kind={kind} orgId={s.org.id} rows={rows} count={count} page={f.page} pageSize={PAGE_SIZE} totals={totals}
        categories={cats.data ?? []} suppliers={sups.data ?? []}
        cardMode={cardOnly} perms={{ create: can(P, "financeiro", "create"), edit: can(P, "financeiro", "edit"), delete: can(P, "financeiro", "delete"),
          export: can(P, "financeiro", "export"), import: !cardOnly && can(P, "financeiro.importacao", "create"), renegotiate: can(P, "financeiro.endividamento", "create") }} />
  );
}
