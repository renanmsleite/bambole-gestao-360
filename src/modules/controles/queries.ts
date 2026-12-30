import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { toNumber } from "@/lib/format";
import { monthDays } from "@/lib/finance/store";

const check = <T,>(r: { data: T | null; error: { message: string } | null }): T => { if (r.error) throw new Error(r.error.message); return r.data as T; };

/** Controles à parte que aparecem no menu. O nome é cadastrado pela loja. */
export const notebooks = cache(async (org: string): Promise<{ id: string; name: string }[]> => {
  const db = await createClient();
  return check(await db.from("sales_notebooks").select("id, name").eq("org_id", org).eq("active", true).order("position").order("name"));
});

export interface NotebookDay { id: string; day: string; amount: number; notes: string | null }
export async function notebookDays(id: string, ym: string): Promise<NotebookDay[]> {
  const db = await createClient(), days = monthDays(ym);
  return check(await db.from("sales_notebook_days").select("id, day, amount, notes").eq("notebook_id", id).gte("day", days[0]!).lte("day", days.at(-1)!).order("day"))
    .map((r) => ({ ...r, amount: toNumber(r.amount) }));
}

export interface NotebookMonth { month: string; total: number; days: number; best: number }
export async function notebookMonths(id: string): Promise<NotebookMonth[]> {
  const db = await createClient();
  return (check(await db.rpc("get_notebook_months", { p_notebook: id })) as Record<string, unknown>[])
    .map((r) => ({ month: String(r.month).slice(0, 7), total: toNumber(r.total), days: toNumber(r.days), best: toNumber(r.best) }));
}
