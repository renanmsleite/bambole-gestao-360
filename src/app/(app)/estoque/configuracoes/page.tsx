import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StockSettingsForm } from "@/modules/estoque/ui/settings";

export const metadata: Metadata = { title: "Regras do estoque" };

export default async function StockSettingsPage() {
  const s = await getSession();
  const supabase = await createClient();
  const [{ data }, vc] = await Promise.all([
    supabase.from("organizations").select("stock_target_coverage_days, stock_lead_time_days, stock_variable_cost_pct, stale_stock_days, marketing_min_margin_pct").eq("id", s.org.id).single(),
    supabase.rpc("stock_variable_cost_pct", { p_org: s.org.id }),
  ]);
  const v = vc.data as { pct: number | null; origem: string } | null;
  return (
    <Card><CardHeader><div><CardTitle>Regras de reposição e desconto</CardTitle><CardDescription>Usadas no painel, na análise por marca e nas sugestões.</CardDescription></div></CardHeader>
      <CardContent className="pt-2"><StockSettingsForm values={data ?? {}} canEdit={["proprietario", "administrador"].includes(s.role)}
        dre={v?.origem === "dre_90d" ? v.pct : null} minMargin={data?.marketing_min_margin_pct ?? null} /></CardContent></Card>
  );
}
