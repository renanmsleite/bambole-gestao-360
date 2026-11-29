"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { fromDbError, fromZod, type ActionResult } from "@/lib/actions";
import { taskSchema } from "@/lib/schemas";
import type { z } from "zod";

export async function createTask(input: z.input<typeof taskSchema>): Promise<ActionResult> {
  const parsed = taskSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const s = await getSession();
  const supabase = await createClient();
  const { error } = await supabase.from("tasks").insert({ org_id: s.org.id, ...parsed.data, description: parsed.data.description || null });
  if (error) return fromDbError(error);
  revalidatePath("/");
  return { ok: true, message: "Tarefa criada." };
}

export async function setTaskStatus(id: string, status: "a_fazer" | "em_andamento" | "concluida" | "cancelada"): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("tasks").update({ status }, { count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Tarefa não encontrada ou sem permissão." };
  revalidatePath("/");
  return { ok: true, message: status === "concluida" ? "Tarefa concluída." : "Tarefa atualizada." };
}
