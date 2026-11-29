import { describe, it, expect } from "vitest";
import { computeGoalStatus, workingDaysInMonth } from "@/lib/goals";
import { resolvePeriod } from "@/lib/period";
import { formatBRL, formatDate, parseBRDate, parseBRL, todayISO } from "@/lib/format";
import { buildAlerts } from "@/lib/alerts";
import { saleSchema, entrySchema, localToISO } from "@/lib/schemas";
import { toCSV } from "@/lib/csv";
import { can, toPermissionMap } from "@/lib/permissions";
import type { CommandCenterData } from "@/types/command-center";

describe("formatação pt-BR", () => {
  it("moeda e datas", () => {
    expect(formatBRL(1234.5).replace(/\s/g, " ")).toBe("R$ 1.234,50");
    expect(formatDate("2026-11-29")).toBe("29/11/2026");
    expect(parseBRDate("31/02/2026")).toBeNull();
    expect(parseBRDate("29/11/2026")).toBe("2026-11-29");
  });
  it("interpreta valores digitados no padrão brasileiro", () => {
    expect(parseBRL("R$ 1.234,56")).toBe(1234.56);
    expect(parseBRL("89,9")).toBe(89.9);
    expect(parseBRL("100000")).toBe(100000);
    expect(parseBRL("abc")).toBeNull();
  });
  it("'hoje' respeita o fuso de São Paulo (23h30 em SP já é dia seguinte em UTC)", () => {
    expect(todayISO(new Date("2026-11-30T02:30:00Z"))).toBe("2026-11-29");
  });
  it("converte data/hora local de SP para UTC", () => {
    expect(localToISO("2026-11-29", "21:00")).toBe("2026-11-30T00:00:00.000Z");
  });
});

describe("metas", () => {
  const sixDays = [1, 2, 3, 4, 5, 6];
  it("conta dias úteis do mês conforme dias de funcionamento", () => {
    // novembro/2026: 30 dias, 5 domingos => 25 dias de seg a sáb
    expect(workingDaysInMonth("2026-11-01", sixDays)).toHaveLength(25);
  });
  it("meta diária necessária divide o que falta pelos dias úteis restantes (incluindo hoje)", () => {
    const g = computeGoalStatus({ goal: 100000, achieved: 40000, today: "2026-11-16", monthStart: "2026-11-01", weekdays: sixDays });
    expect(g.workingDaysLeft).toBe(13); // 16..30 sem domingos 22 e 29
    expect(g.dailyNeeded).toBeCloseTo(60000 / 13, 2);
    expect(g.remaining).toBe(60000);
    expect(g.pace).toBe("abaixo"); // 40% atingido x 12/25 = 48% esperado
  });
  it("sem meta: não calcula ritmo nem meta diária", () => {
    const g = computeGoalStatus({ goal: null, achieved: 5000, today: "2026-11-16", monthStart: "2026-11-01", weekdays: sixDays });
    expect(g.pace).toBe("sem_meta");
    expect(g.dailyNeeded).toBeNull();
  });
  it("meta batida: falta zero e ritmo acima", () => {
    const g = computeGoalStatus({ goal: 100000, achieved: 120000, today: "2026-11-20", monthStart: "2026-11-01", weekdays: sixDays });
    expect(g.remaining).toBe(0);
    expect(g.dailyNeeded).toBe(0);
    expect(g.pace).toBe("acima");
  });
});

describe("períodos", () => {
  it("resolve presets a partir de 'hoje'", () => {
    expect(resolvePeriod({ periodo: "mes" }, "2026-11-29")).toMatchObject({ from: "2026-11-01", to: "2026-11-29" });
    expect(resolvePeriod({ periodo: "mes_anterior" }, "2026-11-29")).toMatchObject({ from: "2026-10-01", to: "2026-10-31" });
    expect(resolvePeriod({ periodo: "semana" }, "2026-11-29")).toMatchObject({ from: "2026-11-23" }); // segunda
    expect(resolvePeriod({ periodo: "7d" }, "2026-11-29")).toMatchObject({ from: "2026-11-23", to: "2026-11-29" });
  });
  it("personalizado inválido cai no mês atual", () => {
    expect(resolvePeriod({ periodo: "personalizado", de: "2026-11-30", ate: "2026-11-01" }, "2026-11-29").preset).toBe("mes");
  });
});

describe("validação de venda", () => {
  const base = { unit_id: "0e2a6a8e-6f8a-4b8a-9f6a-1c2b3d4e5f60", date: "2026-11-29", payment_method: "pix" as const,
    items: [{ description: "Vestido", quantity: 1, unit_price: "149,90" }] };
  it("aceita venda válida e converte valores brasileiros", () => {
    const r = saleSchema.parse(base);
    expect(r.items[0]!.unit_price).toBe(149.9);
  });
  it("rejeita desconto maior que subtotal e venda sem itens", () => {
    expect(saleSchema.safeParse({ ...base, discount: "200" }).success).toBe(false);
    expect(saleSchema.safeParse({ ...base, items: [] }).success).toBe(false);
  });
  it("conta a pagar exige valor positivo", () => {
    expect(entrySchema.safeParse({ kind: "pagar", description: "Aluguel", amount: "0", due_date: "2026-12-05" }).success).toBe(false);
  });
});

describe("alertas estratégicos", () => {
  const base: CommandCenterData = {
    reference: { today: "2026-11-16", week_start: "2026-11-16", month_start: "2026-11-01", year_start: "2026-01-01", from: "2026-11-01", to: "2026-11-16", timezone: "America/Sao_Paulo" },
    access: { sales: true, finance: true, crm: true, marketing: true, stock: true },
    sales: { today: 0, week: 0, month: 40000, year: 40000, period: 40000, month_count: 100, period_count: 100, daily_month: [], monthly_12: [],
      by_channel: [], by_brand: [], by_seller: [], cogs_month: 0, cogs_coverage: 20, has_any: true },
    finance: { balance: 1000, payable_pending: 5000, payable_count: 2, payable_next7: 4000, receivable_pending: 0, card_receivables: 0,
      card_overdue_count: 0, overdue_total: 1500, overdue_count: 1, expenses_month: 0, card_fees_month: 0, cash_flow_6m: [], upcoming: [], has_any: true },
    goal: null, working_weekdays: [1, 2, 3, 4, 5, 6], stock: null, customers: null, campaigns: null, tasks: [],
  };
  it("prioriza atraso e caixa insuficiente como críticos e cobra meta ausente", () => {
    const g = computeGoalStatus({ goal: null, achieved: 40000, today: "2026-11-16", monthStart: "2026-11-01", weekdays: [1, 2, 3, 4, 5, 6] });
    const ids = buildAlerts(base, g).map((a) => a.id);
    expect(ids.slice(0, 2).sort()).toEqual(["cash", "overdue"]);
    expect(ids).toContain("no-goal");
    expect(ids).toContain("cogs");
  });
  it("sem dados financeiros visíveis não gera alerta financeiro", () => {
    const g = computeGoalStatus({ goal: 1, achieved: 1, today: "2026-11-16", monthStart: "2026-11-01", weekdays: [1] });
    expect(buildAlerts({ ...base, finance: null }, g).some((a) => a.id === "overdue")).toBe(false);
  });
});

describe("utilitários", () => {
  it("CSV com ; e BOM para Excel pt-BR", () => {
    const csv = toCSV(["Nome", "Valor"], [["Kyly; infantil", 10.5]]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain('"Kyly; infantil";10,5');
  });
  it("mapa de permissões nega por padrão", () => {
    const m = toPermissionMap([{ permission_key: "central", can_view: true, can_create: false, can_edit: false, can_delete: false, can_export: false }]);
    expect(can(m, "central")).toBe(true);
    expect(can(m, "financeiro")).toBe(false);
  });
});
