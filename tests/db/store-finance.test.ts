import { describe, it, expect, beforeAll } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb, createUser, asUser } from "./setup";

type Row = Record<string, any>;
let db: PGlite;
let owner: string, other: string, org: string, org2: string, cat: string, sup: string;
const q = (u: string, sql: string, p: unknown[] = []) => asUser(db, u, async (tx) => (await tx.query<Row>(sql, p)).rows);
const one = async (u: string, sql: string, p: unknown[] = []) => (await q(u, sql, p))[0]!;
const day = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dona@fin.test", "Dona");
  other = await createUser(db, "outra@fin.test", "Outra");
  org = (await one(owner, `select create_organization('Loja A') id`)).id;
  org2 = (await one(other, `select create_organization('Loja B') id`)).id;
  const g = (await one(owner, `insert into financial_groups (org_id, name, dre_group) values ($1, 'Produtos', 'custo_mercadoria') returning id`, [org])).id;
  cat = (await one(owner, `insert into financial_categories (org_id, name, kind, dre_group, group_id) values ($1, 'Roupa', 'pagar', 'custo_mercadoria', $2) returning id`, [org, g])).id;
  sup = (await one(owner, `insert into suppliers (org_id, name) values ($1, 'Marca X') returning id`, [org])).id;
}, 120_000);

const entry = (o: Row) => one(owner, `select create_financial_entries($1::jsonb) ids`, [JSON.stringify({ org_id: org, kind: "pagar", description: "Boleto", category_id: cat, supplier_id: sup, amount: 100, first_due_date: "2026-03-10", ...o })]);

describe("Gestor financeiro da loja", () => {
  it("vendas do dia: grava em lote, corrige o dia já lançado e não duplica com ou sem unidade", async () => {
    await q(owner, `select save_daily_sales($1, $2::jsonb)`, [org, JSON.stringify([
      { day: "2025-12-20", card_gross: 1000, card_net: 950, cash: 0 },
      { day: "2026-03-01", card_gross: 500, card_net: 480, cash: 100 }, { day: "2026-03-02", card_gross: 1, card_net: 1, cash: 0 },
      { day: "2026-03-03", worked: false }])]);
    await q(owner, `select save_daily_sales($1, '[{"day":"2026-03-02","card_gross":300,"card_net":290,"cash":50}]'::jsonb)`, [org]);
    expect((await one(owner, `select count(*)::int n from daily_sales where org_id = $1`, [org])).n).toBe(4);
    await expect(q(owner, `insert into daily_sales (org_id, day) values ($1, '2026-03-02')`, [org])).rejects.toThrow(/duplicate/);
    await expect(q(owner, `select save_daily_sales($1, '[{"day":"2026-03-04","card_gross":10,"card_net":11}]'::jsonb)`, [org])).rejects.toThrow(/líquido/);
    await expect(q(owner, `select save_daily_sales($1, '[{"day":"2026-03-04","card_gross":10}]'::jsonb)`, [org])).rejects.toThrow(/líquido/);
  });

  it("balanço: pago conta no mês do pagamento, aberto no vencimento, cancelado não conta", async () => {
    await entry({ amount: 200, first_due_date: "2026-02-27", paid: true, paid_at: "2026-03-02" }); // vence em fev, pago em mar
    const part = (await entry({ amount: 100, first_due_date: "2026-03-10" })).ids[0];
    await q(owner, `select register_payment($1, '2026-03-05', 40, 5)`, [part]); // 40 + 5 de juros; sobram 60
    const canc = (await entry({ amount: 999, first_due_date: "2026-03-15" })).ids[0];
    await q(owner, `select cancel_entry($1, 'teste')`, [canc]);
    const rows = await q(owner, `select * from get_store_balance($1, null, 2026)`, [org]);
    expect(rows).toHaveLength(13);
    expect(day(rows[0]!.month)).toBe("2025-12-01");
    expect(Number(rows[0]!.card_gross)).toBe(1000);
    const mar = rows.find((r) => day(r.month) === "2026-03-01")!;
    expect([mar.card_gross, mar.card_net, mar.cash, mar.days_worked, mar.days_filled, mar.paid, mar.open].map(Number)).toEqual([800, 770, 150, 2, 3, 245, 60]);
    expect(Number(rows.find((r) => day(r.month) === "2026-02-01")!.paid)).toBe(0);
  });

  it("fornecedor: pago, vencido, a vencer e próximo vencimento", async () => {
    await entry({ amount: 300, installments: 3, first_due_date: "2026-04-10" });
    const r = await one(owner, `select * from get_supplier_totals($1, null, '2026-04-01')`, [org]);
    expect([r.paid, r.overdue, r.upcoming, r.open_count, r.next_amount].map(Number)).toEqual([245, 60, 300, 4, 100]);
    expect(day(r.next_due)).toBe("2026-04-10");
  });

  it("contas_a_vencer: inclui vencidas e respeita o prazo", async () => {
    const t = (await one(owner, `select (now() at time zone 'America/Sao_Paulo')::date::text d`)).d;
    await entry({ description: "Vence hoje", first_due_date: t, barcode: "123" });
    await q(owner, `insert into financial_entries (org_id, kind, description, amount, due_date, competence_date) values ($1, 'pagar', 'Longe', 10, $2::date + 30, $2)`, [org, t]);
    const near = await q(owner, `select * from contas_a_vencer($1, 7)`, [org]);
    expect(near.find((r) => r.descricao === "Vence hoje")).toMatchObject({ situacao: "vence hoje", dias: 0, linha_digitavel: "123", fornecedor: "Marca X", conta: "Roupa" });
    expect(near.some((r) => r.descricao === "Longe")).toBe(false);
    expect((await q(owner, `select * from contas_a_vencer($1, 30)`, [org])).some((r) => r.descricao === "Longe")).toBe(true);
  });

  it("outra empresa não lê nem grava, e recebe erro em vez de zero", async () => {
    expect(await q(other, `select * from daily_sales where org_id = $1`, [org])).toHaveLength(0);
    expect(await q(other, `select * from financial_groups where org_id = $1`, [org])).toHaveLength(0);
    await expect(q(other, `select save_daily_sales($1, '[{"day":"2026-03-09"}]'::jsonb)`, [org])).rejects.toThrow();
    for (const f of [`get_store_balance($1, null, 2026)`, `get_store_accounts($1, null, '2026-01-01', '2026-12-31')`, `get_supplier_totals($1, null, '2026-01-01')`, `contas_a_vencer($1)`])
      await expect(q(other, `select * from ${f}`, [org]), f).rejects.toThrow(/permissão/);
    const g = (await one(owner, `select id from financial_groups where org_id = $1`, [org])).id;
    await expect(q(other, `insert into financial_categories (org_id, name, kind, dre_group, group_id) values ($1, 'X', 'pagar', 'despesa_fixa', $2)`, [org2, g])).rejects.toThrow(/Grupo inválido/);
  });
});
