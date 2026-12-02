import { missingEnv, PROVIDER_BY_ID, STATUS_LABEL, type ProviderId } from "@/lib/integrations/catalog";

export type ConnRow = { provider: string; status: string; account_label: string | null; last_sync_at: string | null; last_success_at: string | null; last_error: string | null; last_error_at: string | null;
  auto_sync: boolean; consecutive_failures: number; next_retry_at: string | null; connected_at: string | null; config: Record<string, unknown>; cursor: Record<string, unknown> };

/** Situação exibida: só "conectada" quando o servidor verificou de verdade; arquivo e variáveis ausentes são ditos como são. */
export function displayStatus(p: ProviderId, c: ConnRow | undefined, extra: { trayConnected?: boolean } = {}): { label: string; tone: "success" | "danger" | "warning" | "default" | "info" | "outline" } {
  const prov = PROVIDER_BY_ID[p];
  if (p === "ecommerce" && extra.trayConnected) return { label: "Conectada (Tray)", tone: "success" };
  if (c?.status === "conectada") return { label: STATUS_LABEL.conectada!, tone: "success" };
  if (c?.status === "erro") return { label: STATUS_LABEL.erro!, tone: "danger" };
  if (c?.status === "desativada") return { label: STATUS_LABEL.desativada!, tone: "default" };
  if (c?.status === "aguardando_autorizacao") return { label: STATUS_LABEL.aguardando_autorizacao!, tone: "warning" };
  if (prov.modes.length === 1 && prov.modes[0] === "arquivo") return { label: c?.last_success_at ? "Por arquivo" : "Por arquivo · nenhuma importação", tone: "info" };
  const miss = missingEnv(prov);
  if (miss.length) return { label: "Não configurada · faltam variáveis no servidor", tone: "outline" };
  if (prov.env.length && !prov.credentials.length && !prov.modes.includes("oauth")) return { label: "Variáveis presentes · não verificada", tone: "warning" };
  return { label: STATUS_LABEL.nao_configurada!, tone: "outline" };
}
