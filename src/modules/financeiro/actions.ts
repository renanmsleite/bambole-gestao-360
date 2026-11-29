"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { fromDbError, fromZod, type ActionResult } from "@/lib/actions";
import { entrySchema } from "@/lib/schemas";
import { todayISO } from "@/lib/format";
import type { z } from "zod";

export async function createEntry(input: z.input<typeof entrySchema>): Promise<ActionResult> {
  const parsed = entrySchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const d = parsed.data;
  const supabase = await createClient();
  const paid = Boolean(d.already_paid);
  const { error } = await supabase.from("financial_entries").insert({
    org_id: s.org.id, unit_id: d.unit_id, kind: d.kind, description: d.description, counterparty: d.counterparty || null,
    category_id: d.category_id, account_id: d.account_id, amount: d.amount, due_date: d.due_date,
    competence_date: d.competence_date || d.due_date, payment_method: d.payment_method || null, notes: d.notes || null,
    status: paid ? "pago" : "pendente", paid_at: paid ? todayISO() : null, paid_amount: paid ? d.amount : null,
  });
  if (error) return fromDbError(error);
  revalidatePath("/");
  return { ok: true, message: d.kind === "pagar" ? "Conta a pagar registrada." : "Conta a receber registrada." };
}

export async function settleEntry(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("settle_entry", { p_entry: id });
  if (error) return fromDbError(error);
  revalidatePath("/");
  return { ok: true, message: "Baixa registrada." };
}
