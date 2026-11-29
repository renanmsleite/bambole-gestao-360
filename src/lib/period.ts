/** Seletor de período global (?periodo=...). Todas as datas são civis em São Paulo. */
import { addDays, endOfMonth, startOfMonth, startOfQuarter, startOfWeek, startOfYear, subMonths, format, parseISO } from "date-fns";
import { todayISO } from "./format";

export const PERIOD_PRESETS = [
  { value: "hoje", label: "Hoje" },
  { value: "7d", label: "Últimos 7 dias" },
  { value: "semana", label: "Esta semana" },
  { value: "mes", label: "Este mês" },
  { value: "mes_anterior", label: "Mês anterior" },
  { value: "30d", label: "Últimos 30 dias" },
  { value: "trimestre", label: "Este trimestre" },
  { value: "ano", label: "Este ano" },
  { value: "personalizado", label: "Personalizado" },
] as const;

export type PeriodPreset = (typeof PERIOD_PRESETS)[number]["value"];

export interface ResolvedPeriod {
  preset: PeriodPreset;
  from: string;
  to: string;
  label: string;
}

const iso = (d: Date) => format(d, "yyyy-MM-dd");
const isISO = (s?: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

export function resolvePeriod(
  params: { periodo?: string | null; de?: string | null; ate?: string | null },
  today: string = todayISO(),
): ResolvedPeriod {
  const t = parseISO(today);
  const preset = (PERIOD_PRESETS.find((p) => p.value === params.periodo)?.value ?? "mes") as PeriodPreset;
  const label = PERIOD_PRESETS.find((p) => p.value === preset)!.label;
  switch (preset) {
    case "hoje": return { preset, from: today, to: today, label };
    case "7d": return { preset, from: iso(addDays(t, -6)), to: today, label };
    case "30d": return { preset, from: iso(addDays(t, -29)), to: today, label };
    case "semana": return { preset, from: iso(startOfWeek(t, { weekStartsOn: 1 })), to: today, label };
    case "mes_anterior": {
      const p = subMonths(t, 1);
      return { preset, from: iso(startOfMonth(p)), to: iso(endOfMonth(p)), label };
    }
    case "trimestre": return { preset, from: iso(startOfQuarter(t)), to: today, label };
    case "ano": return { preset, from: iso(startOfYear(t)), to: today, label };
    case "personalizado": {
      if (isISO(params.de) && isISO(params.ate) && params.de <= params.ate) {
        return { preset, from: params.de, to: params.ate, label: "Personalizado" };
      }
      return { preset: "mes", from: iso(startOfMonth(t)), to: today, label: "Este mês" };
    }
    default: return { preset: "mes", from: iso(startOfMonth(t)), to: today, label: "Este mês" };
  }
}
