import { formatBRL, formatDate } from "@/lib/format";

export interface BillAlert { overdue_n: number; overdue_sum: number; today_n: number; today_sum: number; soon_n: number; soon_sum: number; next_day: string | null; bills: { who: string; amount: number }[] }

/** Texto do aviso: o mais urgente vai no título, porque é o que aparece na tela bloqueada. */
export function billAlertText(a: BillAlert): { title: string; body: string } {
  const n = (x: number, one: string, many: string) => (x === 1 ? `1 conta ${one}` : `${x} contas ${many}`);
  const parts = [
    a.today_n && `${n(a.today_n, "vence hoje", "vencem hoje")}: ${formatBRL(a.today_sum)}`,
    a.overdue_n && `${n(a.overdue_n, "vencida", "vencidas")}: ${formatBRL(a.overdue_sum)}`,
    a.soon_n && `${n(a.soon_n, "vence", "vencem")} ${a.soon_n > 1 ? "a partir de" : "em"} ${formatDate(a.next_day).slice(0, 5)}: ${formatBRL(a.soon_sum)}`,
  ].filter((x): x is string => Boolean(x));
  const total = a.today_n + a.overdue_n + a.soon_n, more = total - a.bills.length;
  const names = a.bills.map((b) => `${b.who} ${formatBRL(b.amount)}`).join(", ") + (more > 0 ? ` e mais ${more}` : "");
  return { title: parts[0] ?? "Nenhuma conta para pagar", body: [...parts.slice(1), names].filter(Boolean).join(". ") };
}

/** Só aceitamos endereços dos serviços de notificação dos navegadores (o servidor faz requisições para eles). */
export function isPushEndpoint(v: string) {
  try {
    const u = new URL(v);
    return u.protocol === "https:" && !u.port && !u.username && (u.hostname === "fcm.googleapis.com" || [".push.apple.com", ".push.services.mozilla.com", ".notify.windows.com"].some((h) => u.hostname.endsWith(h)));
  } catch { return false; }
}
