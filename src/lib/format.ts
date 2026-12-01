/** Padrões brasileiros: BRL, DD/MM/AAAA, America/Sao_Paulo. */
import { TZDate } from "@date-fns/tz";
import { format as dfFormat } from "date-fns";
import { ptBR } from "date-fns/locale";

export const APP_TZ = "America/Sao_Paulo";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const brlCompact = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1 });
const num = new Intl.NumberFormat("pt-BR");
const pct = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });

export function toNumber(v: unknown): number {
  if (v === null || v === undefined || v === "") return 0;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

export const formatBRL = (v: unknown) => brl.format(toNumber(v));
export const formatBRLCompact = (v: unknown) => brlCompact.format(toNumber(v));
export const formatNumber = (v: unknown) => num.format(toNumber(v));
/** Recebe fração (0.42 = 42%). */
export const formatPercent = (v: unknown) => pct.format(toNumber(v));

/** "2026-11-29" (data civil) -> "29/11/2026", sem conversão de fuso. */
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split("-");
    return `${d}/${m}/${y}`;
  }
  return dfFormat(new TZDate(new Date(value), APP_TZ), "dd/MM/yyyy");
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  return dfFormat(new TZDate(new Date(value), APP_TZ), "dd/MM/yyyy 'às' HH:mm");
}

export function formatMonthLabel(isoDate: string, style: "short" | "long" = "short"): string {
  const [y, m] = isoDate.split("-").map(Number);
  const d = new Date(Date.UTC(y!, m! - 1, 15));
  const s = dfFormat(d, style === "short" ? "MMM/yy" : "MMMM 'de' yyyy", { locale: ptBR });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Data civil de hoje em São Paulo, "AAAA-MM-DD". */
export function todayISO(now: Date = new Date()): string {
  return dfFormat(new TZDate(now, APP_TZ), "yyyy-MM-dd");
}

/** "29/11/2026" -> "2026-11-29" (ou null se inválida). */
export function parseBRDate(input: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(input.trim());
  if (!m) return null;
  const [, d, mo, y] = m;
  const date = new Date(Date.UTC(+y!, +mo! - 1, +d!));
  if (date.getUTCDate() !== +d! || date.getUTCMonth() !== +mo! - 1) return null;
  return `${y}-${mo}-${d}`;
}

/** Converte "R$ 1.234,56" / "1234,56" / "1234.56" em número. */
export function parseBRL(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === "number") return Number.isFinite(input) ? input : null;
  let s = input.replace(/[R$\s]/g, "");
  if (s === "") return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Instante de "agora menos N horas" em ISO (fora do render dos componentes). */
export function isoHoursAgo(hours: number): string { return new Date(Date.now() - hours * 3_600_000).toISOString(); }
