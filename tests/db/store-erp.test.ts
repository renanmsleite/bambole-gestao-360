import { describe, it, expect, beforeAll } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb, createUser, asUser } from "./setup";

type Row = Record<string, any>;
let db: PGlite, owner: string, other: string, org: string, sales: string, extra: string, loan: string, rent: string, sup: string;
const q = (u: string, sql: string, p: unknown[] = []) => asUser(db, u, async (tx) => (await tx.query<Row>(sql, p)).rows);
const one = async (u: string, sql: string, p: unknown[] = []) => (await q(u, sql, p))[0]!;
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);
const entry = (o: Row) => one(owner, `select create_financial_entries($1::jsonb) ids`, [JSON.stringify({ org_id: org, kind: "pagar", description: "Conta", amount: 100, first_due_date: "2026-03-10", ...o })]);

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dona@erp.test", "Dona");
  other = await createUser(db, "outra@erp.test", "Outra");
  org = (await one(owner, `select create_organization('Loja A') id`)).id;
  await one(other, `select create_organization('Loja B') id`);
  const cat = async (n: string) => (await one(owner, `select id from financial_categories where org_id = $1 and name = $2`, [org, n])).id;
  sales = await cat("Vendas"); extra = await cat("Outras receitas"); loan = await cat("Empréstimos recebidos");
  rent = (await one(owner, `insert into financial_categories (org_id, name, kind, dre_group) values ($1, 'Aluguel', 'pagar', 'despesa_fixa') returning id`, [org])).id;
  sup = (await one(owner, `insert into suppliers (org_id, name) values ($1, 'Marca X') returning id`, [org])).id;
}, 120_000);

describe("ERP da loja", () => {
  it("balanço traz as vendas do mês consolidadas e outras entradas, sem contar empréstimo como receita", async () => {
    for (const [category_id, amount] of [[sales, 5000], [extra, 70], [loan, 9000]] as const)
      await entry({ kind: "receber", category_id, amount, first_due_date: "2026-02-28", paid: true, paid_at: "2026-02-28" });
    const fev = (await q(owner, `select * from get_store_balance($1, null, 2026)`, [org])).find((r) => iso(r.month) === "2026-02-01")!;
    expect([fev.monthly_net, fev.other_in, fev.card_net, fev.days_filled].map(Number)).toEqual([5000, 70, 0, 0]);
  });

  it("posição do fornecedor no menu: só a própria loja muda, de 1 a 999", async () => {
    expect((await q(owner, `update suppliers set menu_order = 2 where id = $1 returning menu_order`, [sup]))[0]!.menu_order).toBe(2);
    expect(await q(other, `update suppliers set menu_order = 1 where id = $1 returning id`, [sup])).toHaveLength(0);
    await expect(q(owner, `update suppliers set menu_order = 0 where id = $1`, [sup])).rejects.toThrow();
  });

  it("compras por fornecedor e mês", async () => {
    await entry({ supplier_id: sup, category_id: rent, amount: 300, installments: 3, first_due_date: "2027-01-10", description: "Pedido" });
    const rows = await q(owner, `select * from get_supplier_months($1, null, '2027-01-01', '2027-02-28')`, [org]);
    expect(rows.map((r) => [iso(r.month), Number(r.open)]).sort()).toEqual([["2027-01-01", 100], ["2027-02-01", 100]]);
  });

  it("conferência aponta total lançado como conta, duplicado e sem conta; cancelado sai da lista", async () => {
    for (const m of ["01", "02", "03"]) await entry({ category_id: rent, amount: 50.1, first_due_date: `2026-${m}-10`, description: `Aluguel ${m}` });
    const total = (await entry({ category_id: rent, amount: 150.3, first_due_date: "2026-12-10", description: "Aluguel total" })).ids[0];
    await entry({ category_id: rent, supplier_id: sup, amount: 77, description: "Igual", first_due_date: "2026-04-01" });
    await entry({ category_id: rent, supplier_id: sup, amount: 77, description: "Igual", first_due_date: "2026-04-01" });
    await entry({ amount: 12, description: "Solto" });
    const rows = await q(owner, `select * from get_finance_checks($1)`, [org]);
    expect(rows.map((r) => [r.kind, r.description]).sort()).toEqual([["duplicado", "Igual"], ["sem_conta", "Solto"], ["total", "Aluguel total"]]);
    await q(owner, `select cancel_entry($1, 'era o total')`, [total]);
    expect((await q(owner, `select * from get_finance_checks($1)`, [org])).some((r) => r.kind === "total")).toBe(false);
  });

  it("outra empresa não acessa", async () => {
    for (const f of [`get_finance_checks($1)`, `get_store_balance($1, null, 2026)`, `get_supplier_months($1, null, '2026-01-01', '2026-12-31')`])
      await expect(q(other, `select * from ${f}`, [org])).rejects.toThrow(/permissão/);
  });
});

describe("avisos de boletos", () => {
  it("avisa uma vez por dia quem vê o financeiro, separando vencidas, hoje e próximos 3 dias", async () => {
    const o = (await one(owner, `select create_organization('Loja C') id`)).id;
    const today = iso((await one(owner, `select (now() at time zone timezone)::date d from organizations where id = $1`, [o])).d);
    const plus = (n: number) => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);
    const seller = await createUser(db, "vend@erp.test", "Vend");
    await db.query(`insert into memberships (org_id, user_id, role) values ($1, $2, 'vendedor')`, [o, seller]);
    for (const [d, amount] of [[-2, 10], [0, 20], [0, 5], [3, 40], [4, 1000]] as const) await entry({ org_id: o, amount, first_due_date: plus(d), description: `C${d}` });
    const rows = (await db.query<Row>(`select * from claim_bill_alerts()`)).rows.filter((r) => r.org_id === o);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.user_id).toBe(owner);
    expect([rows[0]!.overdue_n, rows[0]!.today_n, rows[0]!.soon_n, Number(rows[0]!.today_sum), Number(rows[0]!.soon_sum)]).toEqual([1, 2, 1, 25, 40]);
    expect(rows[0]!.bills[0]).toMatchObject({ who: "C0", amount: 20 });
    expect((await db.query(`select * from claim_bill_alerts()`)).rows).toHaveLength(0);
    await expect(q(owner, `select * from claim_bill_alerts()`)).rejects.toThrow(/permission/);
  });
  it("cada pessoa só vê os próprios aparelhos; chaves ficam fechadas", async () => {
    await q(owner, `select save_push_subscription('https://fcm.googleapis.com/x', 'p', 'a')`);
    expect(await q(owner, `select endpoint from push_subscriptions`)).toHaveLength(1);
    expect(await q(other, `select endpoint from push_subscriptions`)).toHaveLength(0);
    await db.query(`insert into push_keys (public_key, private_key) values ('pub', 'priv')`);
    expect(await q(owner, `select * from push_keys`)).toHaveLength(0);
    await q(other, `select save_push_subscription('https://fcm.googleapis.com/x', 'p', 'a')`);
    expect(await q(owner, `select endpoint from push_subscriptions`)).toHaveLength(0);
  });
});
