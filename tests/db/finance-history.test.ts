// Importação do histórico financeiro (v0.18.0): já pago/recebido entra liquidado, na conta certa, sem duplicar.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb, createUser, asUser } from "./setup";

type Row = Record<string, any>;
let db: PGlite;
let owner: string, seller: string;
const ids: Record<string, string> = {};
const as = <T>(u: string, fn: (q: (sql: string, p?: unknown[]) => Promise<Row[]>) => Promise<T>) =>
  asUser(db, u, (tx) => fn(async (sql, p = []) => (await tx.query<Row>(sql, p)).rows));
const raw = async (sql: string, p: unknown[] = []) => (await db.query<Row>(sql, p)).rows;

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dona@x.test", "Dona");
  seller = await createUser(db, "vend@x.test", "Vendedora");
  await as(owner, async (q) => {
    ids.org = (await q(`select public.create_organization('Loja') id`))[0]!.id;
    ids.banco = (await q(`insert into financial_accounts (org_id, name, type, opening_balance) values ($1, 'Banco do Brasil', 'banco', 10000) returning id`, [ids.org]))[0]!.id;
    ids.rent = (await q(`select id from financial_categories where org_id = $1 and name = 'Aluguel e condomínio'`, [ids.org]))[0]!.id;
    ids.rev = (await q(`select id from financial_categories where org_id = $1 and kind = 'receber' order by name limit 1`, [ids.org]))[0]!.id;
  });
  await raw(`insert into memberships (org_id, user_id, role) values ($1, $2, 'vendedor')`, [ids.org, seller]);
}, 300_000);

const rows = () => [
  { kind: "pagar", description: "Aluguel março", amount: 3200, first_due_date: "2025-03-10", competence_date: "2025-03-01", paid: true, paid_at: "2025-03-10", account_id: ids.banco, category_id: ids.rent, payment_method: "pix", import_hash: "h1" },
  { kind: "pagar", description: "Aluguel abril", amount: 3200, first_due_date: "2025-04-10", competence_date: "2025-04-01", paid: true, paid_at: "2025-04-12", account_id: ids.banco, category_id: ids.rent, import_hash: "h2" },
];

describe("histórico financeiro", () => {
  it("importa o lote inteiro como já pago, na conta informada, sem virar atraso", async () => {
    const r = (await as(owner, (q) => q(`select public.import_financial_titles($1, $2::jsonb) r`, [ids.org, JSON.stringify(rows())])))[0]!.r;
    expect(r).toEqual({ inserted: 2, skipped: 0 });
    const e = await raw(`select status, paid_at::text p, paid_amount, account_id from financial_entries where import_hash in ('h1','h2') order by due_date`);
    expect(e.map((x) => [x.status, x.p, Number(x.paid_amount), x.account_id])).toEqual([["pago", "2025-03-10", 3200, ids.banco], ["pago", "2025-04-12", 3200, ids.banco]]);
    const pays = await raw(`select count(*) n, sum(p.amount) v from financial_payments p join financial_entries e on e.id = p.entry_id where e.import_hash in ('h1','h2') and p.account_id = $1`, [ids.banco]);
    expect([Number(pays[0]!.n), Number(pays[0]!.v)]).toEqual([2, 6400]);
    const bal = await as(owner, (q) => q(`select saldo from account_balances($1, null) where name = 'Banco do Brasil'`, [ids.org]));
    expect(Number(bal[0]!.saldo)).toBe(3600);
  });
  it("reimportar o mesmo arquivo não duplica", async () => {
    const r = (await as(owner, (q) => q(`select public.import_financial_titles($1, $2::jsonb) r`, [ids.org, JSON.stringify(rows())])))[0]!.r;
    expect(r).toEqual({ inserted: 0, skipped: 2 });
  });
  it("entra na DRE pelo caixa (data do pagamento) e pela competência", async () => {
    const dre = async (m: string, regime: string) => (await as(owner, (q) => q(`select public.get_dre($1, null, $2, $2, $3) d`, [ids.org, m, regime])))[0]!.d.total;
    expect((await dre("2025-04-01", "competencia")).despesas_fixas).toBe(3200);
    expect((await dre("2025-04-01", "caixa")).despesas_fixas).toBe(3200);
  });
  it("receitas mensais entram como recebidas", async () => {
    const r = (await as(owner, (q) => q(`select public.import_financial_titles($1, $2::jsonb) r`, [ids.org, JSON.stringify([
      { kind: "receber", description: "Vendas março/2025", amount: 48500, first_due_date: "2025-03-31", competence_date: "2025-03-01", paid: true, paid_at: "2025-03-31", account_id: ids.banco, category_id: ids.rev, import_hash: "r1" }])])))[0]!.r;
    expect(r.inserted).toBe(1);
    expect((await raw(`select status from financial_entries where import_hash = 'r1'`))[0]!.status).toBe("pago");
  });
  it("quem não tem permissão de importação não importa", async () => {
    await expect(as(seller, (q) => q(`select public.import_financial_titles($1, '[]'::jsonb)`, [ids.org]))).rejects.toThrow(/Sem permissão/);
  });
});
