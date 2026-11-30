/** Formato retornado pela função SQL public.get_command_center. Números chegam como number|string (numeric). */
type Num = number | string;

export interface CommandCenterData {
  reference: { today: string; week_start: string; month_start: string; year_start: string; from: string; to: string; timezone: string };
  access: { sales: boolean; finance: boolean; crm: boolean; marketing: boolean; stock: boolean };
  sales: null | {
    today: Num; week: Num; month: Num; year: Num; period: Num;
    month_count: number; period_count: number;
    daily_month: { date: string; total: Num }[];
    monthly_12: { month: string; total: Num }[];
    by_channel: { name: string; total: Num; count: number }[];
    by_brand: { name: string; total: Num; qty: number }[];
    by_seller: { user_id: string | null; name: string; total: Num; count: number; ticket: Num }[];
    cogs_month: Num;
    cogs_coverage: Num | null;
    has_any: boolean;
  };
  finance: null | {
    balance: Num; payable_pending: Num; payable_count: number; payable_next7: Num;
    receivable_pending: Num; card_receivables: Num; card_overdue_count: number;
    overdue_total: Num; overdue_count: number; expenses_month: Num; card_fees_month: Num; operating_result_month?: Num | null;
    cash_flow_6m: { month: string; in: Num; out: Num }[];
    upcoming: { id: string; kind: "pagar" | "receber"; description: string; counterparty: string | null; amount: Num; due_date: string }[];
    has_any: boolean;
  };
  goal: null | { amount: Num; scope: "empresa" | "unidade" };
  working_weekdays: number[];
  /** Dias de funcionamento do mês pelo calendário real (v0.4.0+). */
  open_days_month?: string[];
  stock: null | { cost: Num; sale: Num; units: Num; skus: number; missing_cost: number; low: number };
  customers: null | { active: number; total: number; active_days: number };
  campaigns: null | { id: string; name: string; starts_on: string; ends_on: string | null }[];
  tasks: { id: string; title: string; priority: "baixa" | "media" | "alta" | "urgente"; status: string; due_date: string | null; assigned_to: string | null }[];
}
