import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { can } from "@/lib/permissions";
import { EmptyState } from "@/components/ui/empty-state";
import { AccountsManager } from "@/modules/configuracoes/ui/accounts-manager";

export const metadata: Metadata = { title: "Contas e saldos" };

export default async function AccountsPage() {
  const s = await getSession();
  if (!can(s.permissions, "financeiro")) return <EmptyState title="Sem acesso ao financeiro" />;
  const supabase = await createClient();
  const [accounts, categories] = await Promise.all([
    supabase.from("financial_accounts").select("id, name, type, opening_balance, unit_id, active").eq("org_id", s.org.id).order("name"),
    supabase.from("financial_categories").select("id, name, kind, dre_group").eq("org_id", s.org.id).order("kind").order("name"),
  ]);
  return <AccountsManager accounts={(accounts.data ?? []).map((a) => ({ ...a, opening_balance: Number(a.opening_balance) }))}
    categories={categories.data ?? []} units={s.units} canEdit={can(s.permissions, "financeiro", "edit")} canCreate={can(s.permissions, "financeiro", "create")} />;
}
