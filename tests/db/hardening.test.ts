// Regressão da auditoria v0.15.0 (docs/AUDITORIA.md): segurança do banco e cadeia financeira.
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb, createUser, asUser } from "./setup";

type Row = Record<string, any>;
let db: PGlite;
let owner: string, outsider: string;
const ids: Record<string, string> = {};

const as = <T>(u: string, fn: (q: (sql: string, p?: unknown[]) => Promise<Row[]>) => Promise<T>) =>
  asUser(db, u, (tx) => fn(async (sql, p = []) => (await tx.query<Row>(sql, p)).rows));
const raw = async (sql: string, p: unknown[] = []) => (await db.query<Row>(sql, p)).rows;
const num = (v: unknown) => Number(v);

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dono@x.test", "Dono");
  outsider = await createUser(db, "outra@x.test", "Outra");
  await as(owner, async (q) => {
    ids.org = (await q(`select public.create_organization('Loja A') id`))[0]!.id;
    ids.unit = (await q(`select id from units where org_id = $1`, [ids.org]))[0]!.id;
    ids.caixa = (await q(`select id from financial_accounts where org_id = $1 and type = 'caixa'`, [ids.org]))[0]!.id;
    ids.banco = (await q(`insert into financial_accounts (org_id, name, type, opening_balance) values ($1, 'Banco', 'banco', 1000) returning id`, [ids.org]))[0]!.id;
    ids.acq = (await q(`insert into card_acquirers (org_id, name, account_id, credit_days, debit_days) values ($1, 'Adquirente', $2, 30, 1) returning id`, [ids.org, ids.banco]))[0]!.id;
    await q(`insert into card_fee_rules (org_id, acquirer_id, payment_type, installments_from, installments_to, fee_pct) values ($1, $2, 'credito', 1, 6, 3.5)`, [ids.org, ids.acq]);
    ids.prod = (await q(`insert into products (org_id, sku, name, cost_price, sale_price) values ($1, 'P1', 'Vestido', 40, 100) returning id`, [ids.org]))[0]!.id;
  });
  await raw(`select public.apply_stock($1, $2, $3, 10, 'entrada', null, null)`, [ids.org, ids.unit, ids.prod]);
  await as(outsider, async (q) => {
    ids.org2 = (await q(`select public.create_organization('Loja B') id`))[0]!.id;
    ids.unit2 = (await q(`select id from units where org_id = $1`, [ids.org2]))[0]!.id;
    ids.emp2 = (await q(`insert into employees (org_id, unit_id, full_name) values ($1, $2, 'Colaborador B') returning id`, [ids.org2, ids.unit2]))[0]!.id;
  });
}, 300_000);

describe("S1 — funções não executáveis sem login", () => {
  it("o papel anon não executa nenhuma função do schema public", async () => {
    const r = await raw(`select count(*) n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prokind = 'f' and has_function_privilege('anon', p.oid, 'execute')`);
    expect(num(r[0]!.n)).toBe(0);
  });
  it("funções de rotina e de leitura de custo da IA continuam negadas ao anon", async () => {
    for (const sig of ["generate_checklist_runs(uuid,date)", "process_due_reminders()", "ai_budget(uuid)"]) {
      const r = await raw(`select has_function_privilege('anon', $1::regprocedure, 'execute') ok`, [`public.${sig}`]);
      expect(r[0]!.ok, sig).toBe(false);
    }
  });
  it("usuário logado mantém as funções de uso normal, mas não as de semeadura", async () => {
    const r = await raw(`select has_function_privilege('authenticated', 'public.register_sale(jsonb)'::regprocedure, 'execute') a,
      has_function_privilege('authenticated', 'public.has_perm(uuid,text,perm_action)'::regprocedure, 'execute') b,
      has_function_privilege('authenticated', 'public.seed_people_permissions(uuid)'::regprocedure, 'execute') c`);
    expect([r[0]!.a, r[0]!.b, r[0]!.c]).toEqual([true, true, false]);
    await expect(as(owner, (q) => q(`select public.seed_people_permissions($1)`, [ids.org]))).rejects.toThrow(/permission denied/);
  });
});

describe("S2/S6/S3 — isolamento e abusos", () => {
  it("avaliação não pode ser movida para colaborador de outra empresa", async () => {
    const rev = await as(owner, async (q) => {
      const emp = (await q(`insert into employees (org_id, unit_id, full_name) values ($1, $2, 'Colaborador A') returning id`, [ids.org, ids.unit]))[0]!.id;
      return (await q(`insert into performance_reviews (employee_id, period_label, scores) values ($1, '2026', '{"a":4}') returning id`, [emp]))[0]!.id;
    });
    await expect(as(owner, (q) => q(`update performance_reviews set employee_id = $2 where id = $1`, [rev, ids.emp2]))).rejects.toThrow(/outro colaborador|row-level security/);
    const r = await raw(`select org_id from performance_reviews where id = $1`, [rev]);
    expect(r[0]!.org_id).toBe(ids.org);
  });
  it("membro não grava consumo de IA diretamente (só o servidor)", async () => {
    await expect(as(owner, (q) => q(`insert into ai_usage (org_id, user_id, feature, status) values ($1, $2, 'assistente', 'ok')`, [ids.org, owner]))).rejects.toThrow(/row-level security/);
  });
  it("criação de nova empresa fica fechada quando a instalação não permite", async () => {
    await raw(`update platform_settings set allow_org_creation = false`);
    const intruder = await createUser(db, "intruso@x.test", "Intruso");
    await expect(as(intruder, (q) => q(`select public.create_organization('Intrusa')`))).rejects.toThrow(/desativada/);
    await raw(`update platform_settings set allow_org_creation = true`);
  });
});

describe("Cadeia financeira venda → títulos → pagamento → DRE → caixa → cancelamento", () => {
  it("cartão parcelado: parcelas líquidas, taxa separada, vencimentos pelo prazo da adquirente", async () => {
    ids.sCard = await as(owner, async (q) => (await q(`select public.register_sale($1::jsonb) id`, [JSON.stringify({
      org_id: ids.org, unit_id: ids.unit, payment_method: "cartao_credito", installments: 2, acquirer_id: ids.acq,
      sold_at: "2026-11-10T12:00:00-03:00", items: [{ product_id: ids.prod, description: "Vestido", quantity: 2, unit_price: 100 }] })]))[0]!.id);
    const e = await raw(`select amount, fee_amount, due_date::text d, competence_date::text c, status, account_id from financial_entries where sale_id = $1 order by due_date`, [ids.sCard]);
    expect(e.map((x) => [num(x.amount), num(x.fee_amount), x.d, x.c, x.status])).toEqual([
      [96.5, 3.5, "2026-12-10", "2026-11-10", "pendente"], [96.5, 3.5, "2027-01-09", "2026-11-10", "pendente"]]);
    expect(e.every((x) => x.account_id === ids.banco)).toBe(true);
  });
  it("venda em PIX entra na conta bancária e em dinheiro entra no caixa (F1)", async () => {
    await as(owner, async (q) => {
      ids.sPix = (await q(`select public.register_sale($1::jsonb) id`, [JSON.stringify({ org_id: ids.org, unit_id: ids.unit, payment_method: "pix", sold_at: "2026-11-11T12:00:00-03:00", items: [{ product_id: ids.prod, description: "Vestido", quantity: 1, unit_price: 100 }] })]))[0]!.id;
      ids.sCash = (await q(`select public.register_sale($1::jsonb) id`, [JSON.stringify({ org_id: ids.org, unit_id: ids.unit, payment_method: "dinheiro", sold_at: "2026-11-12T12:00:00-03:00", items: [{ product_id: ids.prod, description: "Vestido", quantity: 1, unit_price: 100 }] })]))[0]!.id;
    });
    const p = await raw(`select e.sale_id, p.account_id from financial_payments p join financial_entries e on e.id = p.entry_id where e.sale_id in ($1, $2)`, [ids.sPix, ids.sCash]);
    expect(p.find((x) => x.sale_id === ids.sPix)!.account_id).toBe(ids.banco);
    expect(p.find((x) => x.sale_id === ids.sCash)!.account_id).toBe(ids.caixa);
    const b = await as(owner, (q) => q(`select name, saldo from account_balances($1, null) order by name`, [ids.org]));
    expect(Object.fromEntries(b.map((x) => [x.name, num(x.saldo)]))).toMatchObject({ Banco: 1100, "Caixa da loja": 100 });
  });
  it("pagamento parcial e quitação com juros", async () => {
    const e1 = (await raw(`select id from financial_entries where sale_id = $1 order by due_date limit 1`, [ids.sCard]))[0]!.id;
    await as(owner, (q) => q(`select public.register_payment($1, '2026-12-10', 50, 0, 0, 0, $2)`, [e1, ids.banco]));
    expect((await raw(`select status, paid_amount from financial_entries where id = $1`, [e1]))[0]).toMatchObject({ status: "parcial", paid_amount: "50.00" });
    await as(owner, (q) => q(`select public.register_payment($1, '2026-12-12', 46.5, 2, 0, 0, $2)`, [e1, ids.banco]));
    expect((await raw(`select status, paid_amount from financial_entries where id = $1`, [e1]))[0]).toMatchObject({ status: "pago", paid_amount: "96.50" });
  });
  it("DRE separa competência e caixa", async () => {
    const rent = (await raw(`select id from financial_categories where org_id = $1 and name = 'Aluguel e condomínio'`, [ids.org]))[0]!.id;
    await as(owner, (q) => q(`insert into financial_entries (org_id, kind, description, category_id, amount, due_date, competence_date) values ($1, 'pagar', 'Aluguel nov', $2, 300, '2026-12-05', '2026-11-01')`, [ids.org, rent]));
    const dre = async (m: string, r: string) => (await as(owner, (q) => q(`select public.get_dre($1, null, $2, $2, $3) d`, [ids.org, m, r])))[0]!.d.total;
    const comp = await dre("2026-11-01", "competencia");
    expect([comp.receita_bruta, comp.cmv, comp.taxas_cartao, comp.despesas_fixas, comp.resultado_liquido]).toEqual([400, 160, 7, 300, -67]);
    const caixaNov = await dre("2026-11-01", "caixa");
    expect([caixaNov.receita_bruta, caixaNov.despesas_fixas]).toEqual([200, 0]);
    const caixaDez = await dre("2026-12-01", "caixa");
    expect([caixaDez.receita_bruta, caixaDez.taxas_cartao, caixaDez.receitas_financeiras]).toEqual([100, 3.5, 2]);
  });
  it("cancelamento estorna pela mesma conta, devolve estoque e sai da DRE", async () => {
    await as(owner, (q) => q(`select public.cancel_sale($1, 'Cliente desistiu', true)`, [ids.sPix]));
    const est = await raw(`select e.kind, e.amount, p.account_id from financial_entries e join financial_payments p on p.entry_id = e.id where e.sale_id = $1 and e.kind = 'pagar'`, [ids.sPix]);
    expect(est).toHaveLength(1);
    expect([num(est[0]!.amount), est[0]!.account_id]).toEqual([100, ids.banco]);
    expect(num((await raw(`select quantity from stock_levels where product_id = $1`, [ids.prod]))[0]!.quantity)).toBe(7);
    const comp = (await as(owner, (q) => q(`select public.get_dre($1, null, '2026-11-01', '2026-11-01', 'competencia') d`, [ids.org])))[0]!.d.total;
    expect([comp.receita_bruta, comp.cmv]).toEqual([300, 120]);
  });
});
