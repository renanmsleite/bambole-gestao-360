import { describe, it, expect, beforeAll } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { createTestDb, createUser, asUser } from "./setup";
import { todayISO } from "@/lib/format";

let db: PGlite;
let owner: string, fin: string, seller: string, mkt: string;
let org: string, unit: string, acct: string;
const today = todayISO();
const addDays = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

type Row = Record<string, any>;
const q1 = async (tx: Transaction, sql: string, params: unknown[] = []) => (await tx.query<Row>(sql, params)).rows[0]!;
const qa = async (tx: Transaction, sql: string, params: unknown[] = []) => (await tx.query<Row>(sql, params)).rows;
const asOwner = <T>(fn: (tx: Transaction) => Promise<T>) => asUser(db, owner, fn);
const asFin = <T>(fn: (tx: Transaction) => Promise<T>) => asUser(db, fin, fn);
const cat = (tx: Transaction, name: string) => q1(tx, `select id from financial_categories where org_id = $1 and name = $2`, [org, name]).then((r) => r.id as string);
const entries = (tx: Transaction, payload: Row) =>
  q1(tx, `select public.create_financial_entries($1::jsonb) ids`, [JSON.stringify({ org_id: org, ...payload })]).then((r) => r.ids as string[]);
const pay = (tx: Transaction, id: string, date: string, amount: number, extra: Row = {}) =>
  tx.query(`select public.register_payment($1, $2, $3, $4, $5, $6, $7, null, null, $8)`,
    [id, date, amount, extra.interest ?? 0, extra.fine ?? 0, extra.discount ?? 0, extra.account ?? null, extra.divergence ?? false]);

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dona@fin.test", "Dona");
  fin = await createUser(db, "fin@fin.test", "Financeiro");
  seller = await createUser(db, "vend@fin.test", "Vendedora");
  mkt = await createUser(db, "mkt@fin.test", "Marketing");
  org = await asOwner(async (tx) => (await q1(tx, `select public.create_organization('Bambolê Fin') id`)).id);
  await asOwner(async (tx) => {
    await tx.query(`select public.add_member($1, $2, 'financeiro')`, [org, fin]);
    await tx.query(`select public.add_member($1, $2, 'vendedor')`, [org, seller]);
    await tx.query(`select public.add_member($1, $2, 'marketing')`, [org, mkt]);
    unit = (await q1(tx, `select id from units where org_id = $1`, [org])).id;
    acct = (await q1(tx, `select id from financial_accounts where org_id = $1`, [org])).id;
    await tx.query(`update financial_accounts set opening_balance = 10000 where id = $1`, [acct]);
  });
});

describe("contas a pagar: parcelamento e pagamentos parciais", () => {
  let ids: string[];
  it("parcela 1.000,00 em 3x: 333,33 + 333,33 + 333,34, vencimentos mensais e competência por parcela", async () => {
    ids = await asFin(async (tx) => entries(tx, { kind: "pagar", description: "Fornecedor Kyly", amount: 1000, installments: 3,
      first_due_date: "2027-01-10", category_id: await cat(tx, "Compra de mercadorias") }));
    const rows = await asFin((tx) => qa(tx, `select amount::float, due_date::text, competence_date::text, installment_number from financial_entries where id = any($1) order by installment_number`, [ids]));
    expect(rows.map((r) => r.amount)).toEqual([333.33, 333.33, 333.34]);
    expect(rows.map((r) => r.due_date)).toEqual(["2027-01-10", "2027-02-10", "2027-03-10"]);
    expect(rows.map((r) => r.competence_date)).toEqual(["2027-01-10", "2027-02-10", "2027-03-10"]);
  });

  it("pagamento parcial muda o status para parcial e reduz o saldo em aberto", async () => {
    await asFin((tx) => pay(tx, ids[0]!, "2026-11-20", 100));
    const r = await asFin((tx) => q1(tx, `select status, open_amount::float, display_status from v_financial_entries where id = $1`, [ids[0]]));
    expect(r).toMatchObject({ status: "parcial", open_amount: 233.33, display_status: "parcialmente_paga" });
  });

  it("bloqueia pagamento acima do saldo em aberto", async () => {
    await expect(asFin((tx) => pay(tx, ids[0]!, "2026-11-21", 300))).rejects.toThrow(/maior que o saldo/);
  });

  it("quitação com juros e multa: título pago, valor efetivo inclui encargos", async () => {
    await asFin((tx) => pay(tx, ids[0]!, "2026-11-25", 233.33, { interest: 5, fine: 2 }));
    const r = await asFin((tx) => q1(tx, `select status, paid_at::text, paid_amount::float, total_paid::float from v_financial_entries where id = $1`, [ids[0]]));
    expect(r).toEqual({ status: "pago", paid_at: "2026-11-25", paid_amount: 333.33, total_paid: 340.33 });
  });

  it("estornar (excluir) um pagamento reabre o título", async () => {
    await asOwner((tx) => tx.query(`delete from financial_payments where entry_id = $1 and amount = 100`, [ids[0]]));
    const r = await asFin((tx) => q1(tx, `select status, open_amount::float from v_financial_entries where id = $1`, [ids[0]]));
    expect(r).toEqual({ status: "parcial", open_amount: 100 });
  });

  it("não permite cancelar título com pagamento; permite sem pagamento", async () => {
    await expect(asFin((tx) => tx.query(`select public.cancel_entry($1, 'teste')`, [ids[0]]))).rejects.toThrow(/sem pagamentos/);
    await asFin((tx) => tx.query(`select public.cancel_entry($1, 'pedido cancelado')`, [ids[2]]));
    const r = await asFin((tx) => q1(tx, `select display_status from v_financial_entries where id = $1`, [ids[2]]));
    expect(r.display_status).toBe("cancelada");
  });
});

describe("status automáticos e valor atualizado", () => {
  it("a vencer, vence hoje e vencida pela data real; juros e multa estimados no atraso", async () => {
    const [a, h, v] = await asFin(async (tx) => [
      (await entries(tx, { kind: "pagar", description: "A vencer", amount: 100, first_due_date: addDays(today, 5) }))[0],
      (await entries(tx, { kind: "pagar", description: "Hoje", amount: 100, first_due_date: today }))[0],
      (await entries(tx, { kind: "pagar", description: "Atrasada", amount: 1000, first_due_date: addDays(today, -30), fine_pct: 2, interest_month_pct: 1 }))[0],
    ]);
    const rows = await asFin((tx) => qa(tx, `select id, display_status, est_fine::float, est_interest::float, updated_amount::float, days_late from v_financial_entries where id = any($1)`, [[a, h, v]]));
    const by = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(by[a!]!.display_status).toBe("a_vencer");
    expect(by[h!]!.display_status).toBe("vence_hoje");
    expect(by[v!]).toMatchObject({ display_status: "vencida", days_late: 30, est_fine: 20, est_interest: 10, updated_amount: 1030 });
  });
});

describe("recebíveis de cartão: operadora, bandeira, parcelas e divergência", () => {
  let acq: string;
  it("aplica a taxa mais específica (bandeira + faixa de parcelas)", async () => {
    acq = await asFin(async (tx) => {
      const a = (await q1(tx, `insert into card_acquirers (org_id, name, credit_days, debit_days, account_id) values ($1, 'Stone', 30, 1, $2) returning id`, [org, acct])).id;
      await tx.query(`insert into card_fee_rules (org_id, acquirer_id, card_brand, payment_type, installments_from, installments_to, fee_pct) values
        ($1, $2, 'todas', 'credito', 1, 1, 3.0), ($1, $2, 'todas', 'credito', 2, 12, 5.0), ($1, $2, 'visa', 'credito', 2, 6, 4.5), ($1, $2, 'todas', 'debito', 1, 1, 1.2)`, [org, a]);
      return a;
    });
    const fees = await asFin((tx) => q1(tx, `select public.card_fee_for($1, $2, 'visa', 'credito', 3)::float v3, public.card_fee_for($1, $2, 'elo', 'credito', 3)::float e3,
      public.card_fee_for($1, $2, 'visa', 'credito', 1)::float v1, public.card_fee_for($1, $2, 'visa', 'credito', 10)::float v10`, [org, acq]));
    expect(fees).toEqual({ v3: 4.5, e3: 5, v1: 3, v10: 5 });
  });

  it("venda Visa 3x gera recebíveis brutos/líquidos e conta de depósito da operadora", async () => {
    const saleId = await asUser(db, seller, async (tx) => (await q1(tx, `select public.register_sale($1::jsonb) id`, [JSON.stringify({
      org_id: org, unit_id: unit, sold_at: "2026-10-15T14:00:00-03:00", payment_method: "cartao_credito", installments: 3,
      acquirer_id: acq, card_brand: "Visa", items: [{ description: "Conjunto", quantity: 1, unit_price: 600, unit_cost: 250 }] })])).id);
    const rows = await asFin((tx) => qa(tx, `select amount::float, fee_amount::float, gross_amount::float, due_date::text, account_id, sale_date::text
      from v_financial_entries where sale_id = $1 order by installment_number`, [saleId]));
    expect(rows.map((r) => r.gross_amount)).toEqual([200, 200, 200]);
    expect(rows.map((r) => r.fee_amount)).toEqual([9, 9, 9]);
    expect(rows.map((r) => r.amount)).toEqual([191, 191, 191]);
    expect(rows.map((r) => r.due_date)).toEqual(["2026-11-14", "2026-12-14", "2027-01-13"]);
    expect(rows[0]!.account_id).toBe(acct);
    expect(rows[0]!.sale_date).toBe("2026-10-15");
  });

  it("recebimento a menor fecha o título e registra a divergência", async () => {
    const id = await asFin(async (tx) => (await q1(tx, `select id from financial_entries where org_id = $1 and acquirer_id is not null and installment_number = 1`, [org])).id);
    await asFin((tx) => pay(tx, id, "2026-11-14", 188.5, { divergence: true }));
    const r = await asFin((tx) => q1(tx, `select e.status, p.amount::float, p.discount::float, p.total_paid::float, p.is_divergence
      from financial_entries e join financial_payments p on p.entry_id = e.id where e.id = $1`, [id]));
    expect(r).toEqual({ status: "pago", amount: 191, discount: 2.5, total_paid: 188.5, is_divergence: true });
  });
});

describe("renegociação", () => {
  it("títulos em aberto viram novas parcelas; a diferença é juros e o original não é contado duas vezes", async () => {
    const [x, y] = await asFin(async (tx) => {
      const aluguel = await cat(tx, "Aluguel e condomínio");
      const a = (await entries(tx, { kind: "pagar", description: "Aluguel set", amount: 1000, first_due_date: "2026-09-10", category_id: aluguel }))[0];
      const b = (await entries(tx, { kind: "pagar", description: "Aluguel out", amount: 500, first_due_date: "2026-10-10", category_id: aluguel }))[0];
      await pay(tx, b!, "2026-10-10", 200);
      return [a, b];
    });
    const reneg = await asFin(async (tx) => (await q1(tx, `select public.renegotiate_entries($1::jsonb) id`, [JSON.stringify({
      org_id: org, entry_ids: [x, y], creditor: "Imobiliária", new_total: 1500, installments: 3, first_due_date: "2026-12-10" })])).id);
    const r = await asFin((tx) => q1(tx, `select
        (select array_agg(status::text order by due_date) from financial_entries where id = any($1)) olds,
        (select count(*)::int from financial_entries where renegotiation_id = $2) n,
        (select sum(interest_portion)::float from financial_entries where renegotiation_id = $2) juros,
        (select sum(amount)::float from financial_entries where renegotiation_id = $2) total,
        (select original_open::float from renegotiations where id = $2) original`, [[x, y], reneg]));
    expect(r).toEqual({ olds: ["renegociado", "renegociado"], n: 3, juros: 200, total: 1500, original: 1300 });
    await expect(asFin((tx) => pay(tx, x!, "2026-12-01", 10))).rejects.toThrow(/renegociado/);
  });

  it("vendedor não pode renegociar", async () => {
    await expect(asUser(db, seller, (tx) => tx.query(`select public.renegotiate_entries($1::jsonb)`, [JSON.stringify({
      org_id: org, entry_ids: [], new_total: 1, first_due_date: "2027-01-01" })]))).rejects.toThrow(/Sem permissão/);
  });
});

describe("endividamento: empréstimo Price", () => {
  let debt: string;
  it("gera cronograma Price com parcela fixa e principal que soma o valor emprestado", async () => {
    debt = await asFin(async (tx) => (await q1(tx, `select public.create_debt($1::jsonb) id`, [JSON.stringify({
      org_id: org, kind: "emprestimo", creditor: "Banco X", principal: 10000, monthly_rate: 2, system: "price",
      start_date: "2026-08-01", first_due_date: "2026-09-01", installments: 12, register_inflow: true, account_id: acct })])).id);
    const r = await asFin((tx) => q1(tx, `select count(*)::int n, sum(principal_portion)::float principal, sum(interest_portion)::float juros,
      min(amount)::float pmin, max(amount)::float pmax from financial_entries where debt_id = $1 and kind = 'pagar'`, [debt]));
    expect(r.n).toBe(12);
    expect(r.principal).toBeCloseTo(10000, 2);
    expect(r.pmin).toBeGreaterThanOrEqual(945.5);
    expect(r.pmax).toBeLessThanOrEqual(945.7);
    expect(r.juros).toBeCloseTo(945.6 * 12 - 10000, 0);
  });

  it("pagar a 1ª parcela reduz o saldo devedor só pelo principal", async () => {
    const first = await asFin(async (tx) => (await q1(tx, `select id, amount::float, principal_portion::float p from financial_entries where debt_id = $1 and installment_number = 1 and kind = 'pagar'`, [debt])));
    await asFin((tx) => pay(tx, first.id, "2026-09-01", first.amount));
    const o = await asFin(async (tx) => (await q1(tx, `select public.get_debt_overview($1, '2026-09-15') o`, [org])).o);
    const d = o.debts.find((x: Row) => x.id === debt);
    expect(Number(d.saldo_devedor)).toBeCloseTo(10000 - first.p, 2);
    expect(d.parcelas_restantes).toBe(11);
    expect(Number(first.p)).toBeCloseTo(745.6, 1); // 945,60 - 200,00 de juros
  });

  it("no DRE: captação fora do resultado, apenas os juros como despesa financeira, principal fora", async () => {
    const dre = await asOwner(async (tx) => (await q1(tx, `select public.dre_period($1, null, '2026-09-01', '2026-09-30', 'competencia') d`, [org])).d);
    expect(Number(dre.despesas_financeiras)).toBeCloseTo(200, 2);
    expect(Number(dre.fora_do_resultado.amortizacao_principal)).toBeCloseTo(745.6, 1);
    const ago = await asOwner(async (tx) => (await q1(tx, `select public.dre_period($1, null, '2026-08-01', '2026-08-31', 'competencia') d`, [org])).d);
    expect(Number(ago.fora_do_resultado.captacoes)).toBe(10000);
    expect(Number(ago.receita_bruta)).toBe(0);
  });
});

describe("DRE gerencial: competência x caixa", () => {
  let o2: string, u2: string;
  beforeAll(async () => {
    o2 = await asOwner(async (tx) => (await q1(tx, `select public.create_organization('Loja DRE') id`)).id);
    await asOwner(async (tx) => {
      u2 = (await q1(tx, `select id from units where org_id = $1`, [o2])).id;
      await tx.query(`update organizations set card_fee_credit_pct = 4, card_credit_days = 30 where id = $1`, [o2]);
      const c = async (n: string) => (await q1(tx, `select id from financial_categories where org_id = $1 and name = $2`, [o2, n])).id;
      // Venda novembro: 1.000 no crédito 1x (taxa 4%), custo 400, desconto 0
      await tx.query(`select public.register_sale($1::jsonb)`, [JSON.stringify({ org_id: o2, unit_id: u2, sold_at: "2026-11-10T10:00:00-03:00",
        payment_method: "cartao_credito", items: [{ description: "Vestido", quantity: 2, unit_price: 500, unit_cost: 200 }] })]);
      // Venda novembro em PIX: 300 com desconto 20, custo 100
      await tx.query(`select public.register_sale($1::jsonb)`, [JSON.stringify({ org_id: o2, unit_id: u2, sold_at: "2026-11-12T10:00:00-03:00",
        payment_method: "pix", discount: 20, items: [{ description: "Body", quantity: 1, unit_price: 300, unit_cost: 100 }] })]);
      const mk = (body: Row) => tx.query(`select public.create_financial_entries($1::jsonb)`, [JSON.stringify({ org_id: o2, ...body })]);
      await mk({ kind: "pagar", description: "Compra coleção", amount: 5000, first_due_date: "2026-11-05", category_id: await c("Compra de mercadorias"), paid: true, paid_at: "2026-11-05" });
      await mk({ kind: "pagar", description: "Aluguel nov", amount: 2000, first_due_date: "2026-12-05", competence_date: "2026-11-01", category_id: await c("Aluguel e condomínio") });
      await mk({ kind: "pagar", description: "Simples nov", amount: 80, first_due_date: "2026-12-20", competence_date: "2026-11-01", category_id: await c("Impostos sobre vendas") });
      await mk({ kind: "pagar", description: "Comissão", amount: 50, first_due_date: "2026-11-30", category_id: await c("Comissões de vendas"), paid: true, paid_at: "2026-11-30" });
      await mk({ kind: "pagar", description: "Retirada", amount: 1000, first_due_date: "2026-11-30", category_id: await c("Retirada de sócios"), paid: true, paid_at: "2026-11-30" });
      // Recebimento do cartão em dezembro
      const card = (await q1(tx, `select id, amount from financial_entries where org_id = $1 and payment_method = 'cartao_credito'`, [o2]));
      await tx.query(`select public.register_payment($1, '2026-12-10', $2)`, [card.id, card.amount]);
    });
  });

  it("competência: compra de estoque NÃO vira CMV; CMV vem do custo dos itens vendidos", async () => {
    const d = await asOwner(async (tx) => (await q1(tx, `select public.dre_period($1, null, '2026-11-01', '2026-11-30', 'competencia') d`, [o2])).d);
    expect(Number(d.receita_bruta)).toBe(1300);
    expect(Number(d.descontos)).toBe(20);
    expect(Number(d.impostos)).toBe(80);
    expect(Number(d.receita_liquida)).toBe(1200);
    expect(Number(d.cmv)).toBe(500);
    expect(Number(d.cmv_cobertura)).toBe(100);
    expect(Number(d.lucro_bruto)).toBe(700);
    expect(Number(d.taxas_cartao)).toBe(40);
    expect(Number(d.despesas_variaveis)).toBe(90);      // 40 taxa + 50 comissão
    expect(Number(d.margem_contribuicao)).toBe(610);
    expect(Number(d.despesas_fixas)).toBe(2000);
    expect(Number(d.resultado_operacional)).toBe(-1390);
    expect(Number(d.resultado_liquido)).toBe(-1390);
    expect(Number(d.fora_do_resultado.compras_mercadoria)).toBe(5000);
    expect(Number(d.fora_do_resultado.retiradas_socios)).toBe(1000);
  });

  it("caixa: só o que entrou e saiu; compras pagas na linha de custo; cartão entra no mês do recebimento", async () => {
    const nov = await asOwner(async (tx) => (await q1(tx, `select public.dre_period($1, null, '2026-11-01', '2026-11-30', 'caixa') d`, [o2])).d);
    expect(Number(nov.receita_bruta)).toBe(280);         // apenas o PIX (líquido de desconto)
    expect(Number(nov.cmv)).toBe(5000);                  // compras de mercadoria pagas
    expect(Number(nov.despesas_variaveis)).toBe(50);
    expect(Number(nov.despesas_fixas)).toBe(0);
    const dez = await asOwner(async (tx) => (await q1(tx, `select public.dre_period($1, null, '2026-12-01', '2026-12-31', 'caixa') d`, [o2])).d);
    expect(Number(dez.receita_bruta)).toBe(1000);
    expect(Number(dez.taxas_cartao)).toBe(40);
  });

  it("get_dre retorna meses e total consistentes", async () => {
    const r = await asOwner(async (tx) => (await q1(tx, `select public.get_dre($1, null, '2026-11-01', '2026-12-01', 'competencia') r`, [o2])).r);
    expect(r.months).toHaveLength(2);
    const sum = r.months.reduce((a: number, m: Row) => a + Number(m.resultado_liquido), 0);
    expect(Number(r.total.resultado_liquido)).toBeCloseTo(sum, 2);
  });
});

describe("fluxo de caixa e projeções", () => {
  it("saldo inicial + entradas − saídas = saldo final; projeção inclui títulos em aberto", async () => {
    const cf = await asFin(async (tx) => (await q1(tx, `select public.get_cash_flow($1, null, '2026-11-01', '2026-11-30', '2026-11-30') c`, [org])).c);
    expect(Number(cf.saldo_final)).toBeCloseTo(Number(cf.saldo_inicial) + Number(cf.entradas) - Number(cf.saidas), 2);
    expect(cf.projecoes.map((p: Row) => p.days)).toEqual([7, 15, 30, 60, 90, 180]);
    const p180 = cf.projecoes.find((p: Row) => p.days === 180);
    expect(Number(p180.saldo)).toBeCloseTo(Number(cf.saldo_disponivel) + Number(p180.receber) - Number(p180.pagar), 2);
    expect(Number(p180.pagar)).toBeGreaterThan(Number(cf.projecoes[0].pagar) - 0.01);
  });

  it("transferência entre contas não altera o saldo total", async () => {
    const before = await asFin(async (tx) => (await q1(tx, `select public.get_cash_flow($1, null, '2026-11-01', '2026-11-30', '2026-11-30') c`, [org])).c.saldo_disponivel);
    await asFin(async (tx) => {
      const b = (await q1(tx, `insert into financial_accounts (org_id, name, type) values ($1, 'Banco Y', 'banco') returning id`, [org])).id;
      await tx.query(`select public.transfer_between_accounts($1, $2, $3, 500, '2026-11-20')`, [org, acct, b]);
    });
    const after = await asFin(async (tx) => (await q1(tx, `select public.get_cash_flow($1, null, '2026-11-01', '2026-11-30', '2026-11-30') c`, [org])).c.saldo_disponivel);
    expect(Number(after)).toBeCloseTo(Number(before), 2);
  });
});

describe("conciliação", () => {
  it("sugere o título com mesmo valor e concilia criando o pagamento", async () => {
    const entry = await asFin(async (tx) => (await entries(tx, { kind: "pagar", description: "Energia", amount: 412.37, first_due_date: "2026-11-18", account_id: acct }))[0]);
    const line = await asFin(async (tx) => (await q1(tx, `insert into bank_statement_lines (org_id, account_id, line_date, description, amount, import_hash)
      values ($1, $2, '2026-11-19', 'CPFL ENERGIA', -412.37, 'h1') returning id`, [org, acct])).id);
    const sug = await asFin((tx) => qa(tx, `select * from public.reconciliation_suggestions($1, $2)`, [org, acct]));
    expect(sug.some((s) => s.line_id === line && s.entry_id === entry && s.match_type === "titulo")).toBe(true);
    await asFin((tx) => tx.query(`select public.reconcile_line($1, null, $2)`, [line, entry]));
    const r = await asFin((tx) => q1(tx, `select (select status from financial_entries where id = $1) s, (select status from bank_statement_lines where id = $2) l`, [entry, line]));
    expect(r).toEqual({ s: "pago", l: "conciliado" });
  });

  it("importação duplicada é barrada pelo hash", async () => {
    await expect(asFin((tx) => tx.query(`insert into bank_statement_lines (org_id, account_id, line_date, description, amount, import_hash)
      values ($1, $2, '2026-11-19', 'CPFL ENERGIA', -412.37, 'h1')`, [org, acct]))).rejects.toThrow(/duplicate|unique/);
  });
});

describe("permissões do Financeiro", () => {
  it("vendedor e marketing não leem pagamentos nem fluxo de caixa", async () => {
    const n = await asUser(db, seller, async (tx) => (await q1(tx, `select count(*)::int n from financial_payments`)).n);
    expect(n).toBe(0);
    await expect(asUser(db, mkt, (tx) => tx.query(`select public.get_cash_flow($1, null, '2026-11-01', '2026-11-30')`, [org]))).rejects.toThrow(/Sem permissão/);
  });

  it("financeiro sem a funcionalidade DRE (exceção individual) não acessa o DRE", async () => {
    await asOwner((tx) => tx.query(`insert into member_permissions (membership_id, permission_key, can_view)
      select id, 'financeiro.dre', false from memberships where user_id = $1 and org_id = $2`, [fin, org]));
    await expect(asFin((tx) => tx.query(`select public.get_dre($1, null, '2026-11-01', '2026-11-01')`, [org]))).rejects.toThrow(/DRE/);
    await asOwner((tx) => tx.query(`delete from member_permissions where permission_key = 'financeiro.dre'`));
  });

  it("vendedor não registra pagamento", async () => {
    const id = await asFin(async (tx) => (await entries(tx, { kind: "pagar", description: "Teste permissão", amount: 10, first_due_date: "2026-12-01" }))[0]);
    await expect(asUser(db, seller, (tx) => pay(tx, id!, "2026-12-01", 10))).rejects.toThrow(/não encontrado|permissão|security/);
  });

  it("visão financeira devolve dados para a inteligência", async () => {
    const o = await asFin(async (tx) => (await q1(tx, `select public.get_finance_overview($1, null, '2026-11-30') o`, [org])).o);
    expect(o.cash).toBeDefined();
    expect(o.margins).toHaveLength(4);
    expect(o.divergences.quantidade).toBe(1);
    expect(Number(o.divergences.valor)).toBe(2.5);
  });
});

describe("edição de valor", () => {
  it("aumentar o valor de um título pago o reabre como parcial; reduzir abaixo do pago é bloqueado", async () => {
    const id = await asFin(async (tx) => (await entries(tx, { kind: "pagar", description: "Edição", amount: 100, first_due_date: "2026-12-01", paid: true, paid_at: "2026-12-01" }))[0]);
    await asFin((tx) => tx.query(`update financial_entries set amount = 150 where id = $1`, [id]));
    const r = await asFin((tx) => q1(tx, `select status, open_amount::float from v_financial_entries where id = $1`, [id]));
    expect(r).toEqual({ status: "parcial", open_amount: 50 });
    await expect(asFin((tx) => tx.query(`update financial_entries set amount = 80 where id = $1`, [id]))).rejects.toThrow(/menor que o já pago/);
  });
});

describe("DRE direto", () => {
  it("vendedor não consegue chamar dre_period diretamente", async () => {
    await expect(asUser(db, seller, (tx) => tx.query(`select public.dre_period($1, null, '2026-11-01', '2026-11-30')`, [org]))).rejects.toThrow(/DRE/);
  });
});
