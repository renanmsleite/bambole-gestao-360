import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";

/**
 * Autorização do Espaço dos Sócios: proprietário ativo E sócio autorizado (public.is_partner).
 * Independe da matriz de permissões. O banco aplica a mesma regra em cada tabela e função (RLS),
 * esta checagem só evita renderizar a área e rejeita ações cedo.
 */
export const partnerContext = cache(async () => {
  const s = await getSession();
  if (s.role !== "proprietario") return { s, ok: false as const };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("is_partner", { p_org: s.org.id });
  return { s, ok: !error && data === true };
});

export async function requirePartner() {
  const c = await partnerContext();
  if (!c.ok) throw new Error("Acesso restrito aos sócios autorizados.");
  return c.s;
}
