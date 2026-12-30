"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { fromDbError, fromZod, type ActionResult } from "@/lib/actions";
import { parseBRL } from "@/lib/format";

const schema = z.object({
  notebook: z.uuid(), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."), notes: z.string().trim().max(500).optional(),
  amount: z.string().transform((v, ctx) => {
    const n = parseBRL(v);
    if (n === null || n < 0) { ctx.addIssue({ code: "custom", message: "Informe o valor do dia (pode ser zero)." }); return z.NEVER; }
    return Math.round(n * 100) / 100;
  }),
});

export async function saveNotebookDay(input: z.input<typeof schema>): Promise<ActionResult> {
  const p = schema.safeParse(input);
  if (!p.success) return fromZod(p.error);
  const { notebook, ...row } = p.data, db = await createClient();
  const { error } = await db.rpc("save_notebook_days", { p_notebook: notebook, p_rows: [row] });
  if (error) return fromDbError(error);
  revalidatePath(`/controles/${notebook}`);
  return { ok: true, message: "Dia salvo." };
}

export async function deleteNotebookDay(id: string): Promise<ActionResult> {
  const db = await createClient();
  const { error, count } = await db.from("sales_notebook_days").delete({ count: "exact" }).eq("id", z.uuid().parse(id));
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão para excluir." };
  revalidatePath("/controles", "layout");
  return { ok: true, message: "Dia excluído." };
}
