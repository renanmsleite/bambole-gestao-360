"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { fromDbError, fromZod, type ActionResult } from "@/lib/actions";
import { parseBRL } from "@/lib/format";

const refresh = () => revalidatePath("/", "layout");
const money = z.string().transform((v, ctx) => {
  if (v.trim() === "") return 0;
  const n = parseBRL(v);
  if (n === null || n < 0) { ctx.addIssue({ code: "custom", message: "Valor inválido." }); return z.NEVER; }
  return Math.round(n * 100) / 100;
});
const daySchema = z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."), card_gross: money, card_net: money, cash: money, worked: z.boolean(),
  notes: z.string().trim().max(500).optional() })
  .refine((d) => d.card_net <= d.card_gross, { path: ["card_net"], message: "O líquido não pode ser maior que o bruto." })
  .refine((d) => d.card_gross === 0 || d.card_net > 0, { path: ["card_net"], message: "Informe quanto entra depois das taxas." });

export async function saveDay(input: z.input<typeof daySchema>): Promise<ActionResult> {
  const parsed = daySchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const unit = s.unitId ?? (s.units.length === 1 ? s.units[0]!.id : null);
  if (!unit && s.units.length > 1) return { ok: false, error: "Escolha a unidade no topo da tela antes de lançar." };
  const db = await createClient();
  const { error } = await db.rpc("save_daily_sales", { p_org: s.org.id, p_rows: [parsed.data], p_unit: unit });
  if (error) return fromDbError(error);
  refresh();
  return { ok: true, message: "Vendas do dia salvas." };
}

export async function deleteDay(id: string): Promise<ActionResult> {
  const db = await createClient();
  const { error, count } = await db.from("daily_sales").delete({ count: "exact" }).eq("id", z.uuid().parse(id));
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão para excluir." };
  refresh();
  return { ok: true, message: "Lançamento do dia excluído." };
}

/** Cria, renomeia ou desativa uma linha das contas da loja. */
export async function saveLine(input: { id?: string; group_id: string | null; name: string; active?: boolean }): Promise<ActionResult> {
  const parsed = z.object({ id: z.uuid().optional(), group_id: z.uuid().nullable(), name: z.string().trim().min(2, "Informe o nome.").max(120), active: z.boolean().default(true) }).safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const d = parsed.data;
  const s = await getSession();
  const db = await createClient();
  if (d.id) {
    const { error, count } = await db.from("financial_categories").update({ name: d.name, active: d.active }, { count: "exact" }).eq("id", d.id).eq("org_id", s.org.id);
    if (error) return fromDbError(error);
    if (!count) return { ok: false, error: "Sem permissão para editar." };
  } else {
    const { data: g } = await db.from("financial_groups").select("dre_group").eq("id", d.group_id ?? "00000000-0000-0000-0000-000000000000").eq("org_id", s.org.id).maybeSingle();
    if (!g) return { ok: false, error: "Escolha o grupo da conta." };
    const { data: last } = await db.from("financial_categories").select("position").eq("group_id", d.group_id!).order("position", { ascending: false }).limit(1);
    const { error } = await db.from("financial_categories").insert({ org_id: s.org.id, kind: "pagar", name: d.name, group_id: d.group_id, dre_group: g.dre_group, position: (last?.[0]?.position ?? 0) + 1 });
    if (error) return fromDbError(error);
  }
  refresh();
  return { ok: true, message: d.id ? (d.active ? "Conta atualizada." : "Conta desativada. Os lançamentos continuam guardados.") : "Conta criada." };
}
