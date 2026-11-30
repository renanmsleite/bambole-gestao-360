/**
 * Regras de meta (ver BUSINESS_RULES.md §2).
 * Dias úteis = dias de funcionamento configurados (ISO 1=seg ... 7=dom).
 */
import { parseISO, endOfMonth, eachDayOfInterval, getISODay, format } from "date-fns";

export function workingDaysInMonth(monthStart: string, weekdays: number[]): string[] {
  const start = parseISO(monthStart);
  return eachDayOfInterval({ start, end: endOfMonth(start) })
    .filter((d) => weekdays.includes(getISODay(d)))
    .map((d) => format(d, "yyyy-MM-dd"));
}

export interface GoalStatus {
  goal: number;
  achieved: number;
  progress: number;          // fração 0..n
  remaining: number;         // quanto falta (>= 0)
  workingDaysTotal: number;
  workingDaysElapsed: number; // dias úteis já encerrados (antes de hoje)
  workingDaysLeft: number;    // dias úteis restantes, incluindo hoje se for dia útil
  dailyNeeded: number | null; // meta diária necessária daqui pra frente
  expectedByNow: number;      // fração esperada se o ritmo fosse linear nos dias úteis
  pace: "acima" | "no_ritmo" | "abaixo" | "sem_meta";
  projection: number | null;  // projeção de fechamento no ritmo atual
}

export function computeGoalStatus(params: {
  goal: number | null; achieved: number; today: string; monthStart: string; weekdays: number[];
  /** Dias de funcionamento reais (calendário com feriados); quando informado, substitui `weekdays`. */
  openDays?: string[];
}): GoalStatus {
  const { goal, achieved, today, monthStart, weekdays } = params;
  const days = params.openDays ?? workingDaysInMonth(monthStart, weekdays.length ? weekdays : [1, 2, 3, 4, 5, 6]);
  const elapsed = days.filter((d) => d < today).length;
  const left = days.filter((d) => d >= today).length;
  const total = days.length;
  const daysUntilToday = days.filter((d) => d <= today).length;
  const projection = daysUntilToday > 0 ? (achieved / daysUntilToday) * total : null;

  if (!goal || goal <= 0) {
    return { goal: 0, achieved, progress: 0, remaining: 0, workingDaysTotal: total, workingDaysElapsed: elapsed,
      workingDaysLeft: left, dailyNeeded: null, expectedByNow: 0, pace: "sem_meta", projection };
  }
  const remaining = Math.max(goal - achieved, 0);
  const progress = achieved / goal;
  const expectedByNow = total > 0 ? elapsed / total : 0;
  const dailyNeeded = remaining === 0 ? 0 : left > 0 ? remaining / left : null;
  const tolerance = 0.03;
  const pace = progress >= 1 || progress > expectedByNow + tolerance ? "acima"
    : progress >= expectedByNow - tolerance ? "no_ritmo" : "abaixo";
  return { goal, achieved, progress, remaining, workingDaysTotal: total, workingDaysElapsed: elapsed,
    workingDaysLeft: left, dailyNeeded, expectedByNow, pace, projection };
}
