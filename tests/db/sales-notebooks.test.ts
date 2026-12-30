import { describe, it, expect, beforeAll } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb, createUser, asUser } from "./setup";

type Row = Record<string, any>;
let db: PGlite, owner: string, other: string, seller: string, org: string, org2: string, book: string;
const q = (u: string, sql: string, p: unknown[] = []) => asUser(db, u, async (tx) => (await tx.query<Row>(sql, p)).rows);
const one = async (u: string, sql: string, p: unknown[] = []) => (await q(u, sql, p))[0]!;
const save = (u: string, rows: Row[]) => one(u, `select save_notebook_days($1, $2::jsonb) n`, [book, JSON.stringify(rows)]);

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dona@cad.test", "Dona");
  other = await createUser(db, "outra@cad.test", "Outra");
  seller = await createUser(db, "vend@cad.test", "Vendedora");
  org = (await one(owner, `select create_organization('Loja A') id`)).id;
  org2 = (await one(other, `select create_organization('Loja B') id`)).id;
  book = (await one(owner, `insert into sales_notebooks (org_id, name) values ($1, 'Controle X') returning id`, [org])).id;
  const m = (await db.query<Row>(`insert into memberships (org_id, user_id, role) values ($1, $2, 'colaborador') returning id`, [org, seller])).rows[0]!.id;
  await db.query(`insert into member_permissions (membership_id, permission_key, can_view, can_create, can_edit, can_delete) values ($1, 'controles', true, true, true, false)`, [m]);
}, 120_000);

describe("Controles de vendas à parte", () => {
  it("grava em lote, corrige o dia repetido e soma por mês", async () => {
    expect((await save(owner, [{ day: "2026-03-01", amount: 100 }, { day: "2026-03-02", amount: 50.5 }, { day: "2026-04-01", amount: 0 }])).n).toBe(3);
    await save(owner, [{ day: "2026-03-01", amount: 200 }]);
    const m = await q(owner, `select * from get_notebook_months($1)`, [book]);
    expect(m.map((r) => [Number(r.total), r.days, Number(r.best)])).toEqual([[250.5, 2, 200], [0, 0, 0]]);
    await expect(save(owner, [{ day: "2026-03-05", amount: -1 }])).rejects.toThrow(/negativo/);
    await expect(save(owner, [{ day: "2026-03-05" }])).rejects.toThrow(/valor/);
  });

  it("não interfere nas vendas nem no balanço da loja", async () => {
    const r = await q(owner, `select * from get_store_balance($1, null, 2026)`, [org]);
    expect(r.every((x) => [x.card_gross, x.card_net, x.cash, x.days_filled, x.monthly_net, x.other_in].every((v) => Number(v) === 0))).toBe(true);
    expect((await one(owner, `select count(*)::int n from daily_sales where org_id = $1`, [org])).n).toBe(0);
  });

  it("quem só tem o controle lança nele e não vê o financeiro", async () => {
    expect((await save(seller, [{ day: "2026-05-01", amount: 80 }])).n).toBe(1);
    expect(await q(seller, `delete from sales_notebook_days where notebook_id = $1 returning id`, [book])).toHaveLength(0);
    await expect(q(seller, `select * from get_store_balance($1, null, 2026)`, [org])).rejects.toThrow(/permissão/);
  });

  it("outra loja não vê, não grava e não pendura dias no controle alheio", async () => {
    expect(await q(other, `select * from sales_notebooks where id = $1`, [book])).toHaveLength(0);
    expect(await q(other, `select * from get_notebook_months($1)`, [book])).toHaveLength(0);
    await expect(save(other, [{ day: "2026-03-01", amount: 1 }])).rejects.toThrow(/não encontrado/);
    await expect(q(other, `insert into sales_notebook_days (org_id, notebook_id, day, amount) values ($1, $2, '2026-03-09', 1)`, [org2, book])).rejects.toThrow();
  });
});
