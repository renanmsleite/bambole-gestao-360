"use server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { isPushEndpoint } from "@/lib/finance/alerts";
import { pushPublicKey, sendPush } from "@/lib/push/server";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const DENIED = { ok: false as const, error: "Você não tem permissão para ver o financeiro." };
const OFF = { ok: false as const, error: "Os avisos ainda não estão configurados no servidor." };

export async function getPushKey(): Promise<Result<{ key: string }>> {
  if (!can((await getSession()).permissions, "financeiro")) return DENIED;
  const admin = createAdminClient();
  if (!admin) return OFF;
  try { return { ok: true, key: await pushPublicKey(admin) }; } catch (e) { console.error("[push]", e instanceof Error ? e.message : e); return OFF; }
}

const Sub = z.object({ endpoint: z.string().max(1000).refine(isPushEndpoint), p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) });
export async function enableAlerts(input: unknown): Promise<Result> {
  if (!can((await getSession()).permissions, "financeiro")) return DENIED;
  const p = Sub.safeParse(input);
  if (!p.success) return { ok: false, error: "Este navegador não oferece avisos compatíveis. Use o Chrome, Edge, Firefox ou Safari." };
  const { error } = await (await createClient()).rpc("save_push_subscription", { p_endpoint: p.data.endpoint, p_p256dh: p.data.p256dh, p_auth: p.data.auth });
  if (error) { console.error("[push]", error.message); return { ok: false, error: "Não foi possível ativar. Tente novamente." }; }
  return sendTestAlert();
}

export async function disableAlerts(endpoint: string): Promise<Result> {
  await getSession();
  const { error } = await (await createClient()).from("push_subscriptions").delete().eq("endpoint", endpoint);
  return error ? { ok: false, error: "Não foi possível desativar." } : { ok: true };
}

/** Manda um aviso de teste para os aparelhos da própria pessoa. */
export async function sendTestAlert(): Promise<Result> {
  const s = await getSession(), admin = createAdminClient();
  if (!admin) return OFF;
  try {
    const r = await sendPush(admin, [s.user.id], () => ({ title: "Avisos ativados", body: "Todo dia de manhã você recebe aqui as contas vencidas, de hoje e dos próximos 3 dias.", url: "/" }));
    return r.sent ? { ok: true } : { ok: false, error: "O aviso de teste não chegou ao serviço do navegador. Desative e ative de novo." };
  } catch (e) { console.error("[push]", e instanceof Error ? e.message : e); return OFF; }
}
