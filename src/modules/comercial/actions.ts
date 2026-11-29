"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { fromDbError, fromZod, type ActionResult } from "@/lib/actions";
import { localToISO, saleSchema, type SaleInput } from "@/lib/schemas";

export async function registerSale(input: SaleInput): Promise<ActionResult<{ id: string }>> {
  const parsed = saleSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const d = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("register_sale", {
    p: {
      org_id: s.org.id, unit_id: d.unit_id, sold_at: localToISO(d.date, d.time), channel_id: d.channel_id,
      customer_id: d.customer_id, customer_name: d.customer_name, customer_phone: d.customer_phone,
      seller_id: d.seller_id ?? s.user.id, payment_method: d.payment_method, installments: d.installments,
      discount: d.discount, notes: d.notes, items: d.items,
    },
  });
  if (error) return fromDbError(error);
  revalidatePath("/");
  return { ok: true, message: "Venda registrada.", data: { id: String(data) } };
}

export async function cancelSale(id: string, reason: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_sale", { p_sale: id, p_reason: reason });
  if (error) return fromDbError(error);
  revalidatePath("/");
  return { ok: true, message: "Venda cancelada." };
}
