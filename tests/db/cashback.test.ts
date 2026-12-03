// Cashback de ponta a ponta (v0.16.0): uso na venda, limite, base sem cashback, lotes por vencimento,
// cancelamento, devolução parcial, passivo e DRE.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb, createUser, asUser } from "./setup";

type Row = Record<string, any>;
let db: PGlite;
let owner: string;
const ids: Record<string, string> = {};
const as = <T>(fn: (q: (sql: string, p?: unknown[]) => Promise<Row[]>) => Promise<T>) =>
  asUser(db, owner, (tx) => fn(async (sql, p = []) => (await tx.query<Row>(sql, p)).rows));
const raw = async (sql: string, p: unknown[] = []) => (await db.query<Row>(sql, p)).rows;
const n = (v: unknown) => Number(v);
const sale = (body: Row) => as(async (q) => (await q(`select public.register_sale($1::jsonb) id`, [JSON.stringify({
  org_id: ids.org, unit_id: ids.unit, payment_method: "pix", ...body })]))[0]!.id as string);
const item = (price: number, qty = 1) => ({ product_id: ids.prod, description: "Conjunto", quantity: qty, unit_price: price });
const balance = async (c = ids.cust) => n((await as((q) => q(`select public.loyalty_balance($1) b`, [c])))[0]!.b.cashback);

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dona@x.test", "Dona");
  await as(async (q) => {
    ids.org = (await q(`select public.create_organization('Loja') id`))[0]!.id;
    ids.unit = (await q(`select id from units where org_id = $1`, [ids.org]))[0]!.id;
    ids.cust = (await q(`insert into customers (org_id, name, phone) values ($1, 'Ana', '16999990000') returning id`, [ids.org]))[0]!.id;
    ids.cust2 = (await q(`insert into customers (org_id, name) values ($1, 'Bia') returning id`, [ids.org]))[0]!.id;
    ids.prod = (await q(`insert into products (org_id, sku, name, cost_price, sale_price) values ($1, 'C1', 'Conjunto', 40, 100) returning id`, [ids.org]))[0]!.id;
    await q(`insert into loyalty_programs (org_id, cashback_enabled, cashback_pct, cashback_validity_days, max_redeem_pct) values ($1, true, 5, 30, 30)`, [ids.org]);
    await q(`update loyalty_programs set status = 'ativo' where org_id = $1`, [ids.org]);
  });
  await raw(`select public.apply_stock($1, $2, $3, 50, 'entrada', null, null)`, [ids.org, ids.unit, ids.prod]);
}, 300_000);

describe("cashback na venda", () => {
  it("compra com cliente gera 5% com validade de 30 dias", async () => {
    ids.s1 = await sale({ customer_id: ids.cust, sold_at: new Date().toISOString(), items: [item(100, 2)] });
    const l = await raw(`select amount, expires_on - (created_at at time zone 'America/Sao_Paulo')::date dias from loyalty_ledger where sale_id = $1`, [ids.s1]);
    expect([n(l[0]!.amount), n(l[0]!.dias)]).toEqual([10, 30]);
    expect(await balance()).toBe(10);
  });
  it("bloqueia uso acima do saldo, acima de 30% da compra e sem cliente", async () => {
    await expect(sale({ customer_id: ids.cust, items: [item(100)], cashback_used: 20 })).rejects.toThrow(/insuficiente/);
    await expect(sale({ customer_id: ids.cust, items: [item(20)], cashback_used: 10 })).rejects.toThrow(/no máximo 30 %/);
    await expect(sale({ items: [item(100)], cashback_used: 5 })).rejects.toThrow(/Selecione o cliente/);
  });
  it("uso entra como desconto, o financeiro recebe o líquido e o novo cashback incide só no pago", async () => {
    ids.s2 = await sale({ customer_id: ids.cust, items: [item(100)], cashback_used: 10 });
    const s = (await raw(`select discount, cashback_used, total from sales where id = $1`, [ids.s2]))[0]!;
    expect([n(s.discount), n(s.cashback_used), n(s.total)]).toEqual([10, 10, 90]);
    const fe = await raw(`select sum(amount) v from financial_entries where sale_id = $1`, [ids.s2]);
    expect(n(fe[0]!.v)).toBe(90);
    const earned = await raw(`select amount from loyalty_ledger where sale_id = $1 and kind = 'cashback_credito'`, [ids.s2]);
    expect(n(earned[0]!.amount)).toBe(4.5);
    expect(await balance()).toBe(4.5);
  });
  it("uso avulso de cashback (fora de venda) é bloqueado", async () => {
    await expect(as((q) => q(`select public.redeem_loyalty($1, 'cashback_uso', 1)`, [ids.cust]))).rejects.toThrow(/registro da venda/);
  });
  it("cancelamento estorna o ganho e devolve o que foi usado", async () => {
    await as((q) => q(`select public.cancel_sale($1, 'Desistiu', true)`, [ids.s2]));
    expect(await balance()).toBe(10);   // 4,50 − 4,50 + 10 devolvidos
  });
  it("devolução parcial estorna e devolve proporcionalmente", async () => {
    ids.s3 = await sale({ customer_id: ids.cust, items: [item(50, 2)], cashback_used: 10 });   // pago 90, ganha 4,50
    expect(await balance()).toBe(4.5);
    const it1 = (await raw(`select id from sale_items where sale_id = $1`, [ids.s3]))[0]!.id;
    await as((q) => q(`select public.register_return($1::jsonb)`, [JSON.stringify({ sale_id: ids.s3, kind: "devolucao", reason: "Tamanho", refund_amount: 0, items: [{ sale_item_id: it1, quantity: 1, restock: true }] })]));
    const l = await raw(`select kind, amount from loyalty_ledger where sale_id = $1 and kind in ('estorno','cashback_restituido') order by kind`, [ids.s3]);
    expect(l.map((x) => [x.kind, n(x.amount)])).toEqual([["cashback_restituido", 5], ["estorno", -2.25]]);
    expect(await balance()).toBe(7.25);
  });
});

describe("saldo por lotes e passivo", () => {
  it("crédito vencido não consome crédito novo (corrige o saldo antigo)", async () => {
    // Bia: ganhou 10 há 60 dias (venceu há 30), usou os 10 antes de vencer, ganhou 5 hoje → saldo 5
    await raw(`insert into loyalty_ledger (org_id, customer_id, kind, amount, expires_on, created_at, notes) values ($1, $2, 'ajuste', 10, current_date - 30, now() - interval '60 days', 'teste')`, [ids.org, ids.cust2]);
    await raw(`insert into loyalty_ledger (org_id, customer_id, kind, amount, sale_id, created_at, notes) values ($1, $2, 'cashback_uso', -10, $3, now() - interval '45 days', 'teste')`, [ids.org, ids.cust2, ids.s1]);
    await raw(`insert into loyalty_ledger (org_id, customer_id, kind, amount, expires_on, notes) values ($1, $2, 'ajuste', 5, current_date + 30, 'teste')`, [ids.org, ids.cust2]);
    expect(await balance(ids.cust2)).toBe(5);
  });
  it("passivo soma o saldo aberto de todos os clientes", async () => {
    const r = (await as((q) => q(`select public.cashback_liability($1) r`, [ids.org])))[0]!.r;
    expect([n(r.total_aberto), r.clientes]).toEqual([12.25, 2]);
  });
  it("DRE mostra o cashback usado como desconto", async () => {
    const m = new Date().toISOString().slice(0, 7) + "-01";
    const t = (await as((q) => q(`select public.get_dre($1, null, $2, $2, 'competencia') d`, [ids.org, m])))[0]!.d.total;
    expect(t.descontos).toBe(10);   // s3 (s2 cancelada sai do faturamento)
  });
});
