import type { ZodError } from "zod";

export type ActionResult<T = undefined> =
  | { ok: true; message?: string; data?: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

export function fromZod(err: ZodError): ActionResult<never> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of err.issues) {
    const k = issue.path.join(".");
    if (!fieldErrors[k]) fieldErrors[k] = issue.message;
  }
  return { ok: false, error: "Revise os campos destacados.", fieldErrors };
}

/** Traduz erros do Postgres/Supabase para mensagens claras, sem vazar detalhes internos. */
export function fromDbError(error: { code?: string; message?: string } | null | undefined): ActionResult<never> {
  if (!error) return { ok: false, error: "Erro desconhecido." };
  const msg = error.message ?? "";
  if (error.code === "42501" || /row-level security|permission denied/i.test(msg)) {
    // Mensagens próprias (raise exception) já vêm em português
    return { ok: false, error: /[áéíóúãç]/i.test(msg) && !/row-level/i.test(msg) ? msg : "Você não tem permissão para esta ação." };
  }
  if (error.code === "23505") return { ok: false, error: "Já existe um registro com esses dados." };
  if (error.code === "23503") return { ok: false, error: "Este registro está vinculado a outros dados e não pode ser removido." };
  if (["22023", "23514", "P0002"].includes(error.code ?? "")) return { ok: false, error: msg };
  console.error("[db]", error);
  return { ok: false, error: "Não foi possível concluir a operação. Tente novamente." };
}
