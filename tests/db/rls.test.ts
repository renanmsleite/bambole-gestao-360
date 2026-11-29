import { describe, it, expect, beforeAll } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb, createUser, asUser } from "./setup";

let db: PGlite;
let owner: string, seller: string, finance: string, outsider: string, helper: string;
let org: string, unit: string, otherOrg: string;

const one = async <T>(p: Promise<{ rows: T[] }>) => (await p).rows[0]!;

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dona@bambole.test", "Dona Bambolê");
  seller = await createUser(db, "vendedora@bambole.test", "Vendedora");
  finance = await createUser(db, "financeiro@bambole.test", "Financeiro");
  helper = await createUser(db, "colab@bambole.test", "Colaboradora");
  outsider = await createUser(db, "intruso@outra.test", "Intruso");

  org = await asUser(db, owner, async (tx) =>
    (await one(tx.query<{ id: string }>(`select public.create_organization('Bambolê', 'Complexo Terraço') as id`))).id,
  );
  otherOrg = await asUser(db, outsider, async (tx) =>
    (await one(tx.query<{ id: string }>(`select public.create_organization('Outra Loja') as id`))).id,
  );
  unit = await asUser(db, owner, async (tx) =>
    (await one(tx.query<{ id: string }>(`select id from units where org_id = $1`, [org]))).id,
  );
  await asUser(db, owner, async (tx) => {
    await tx.query(`select public.add_member($1, $2, 'vendedor')`, [org, seller]);
    await tx.query(`select public.add_member($1, $2, 'financeiro')`, [org, finance]);
    await tx.query(`select public.add_member($1, $2, 'colaborador')`, [org, helper]);
  });
});

describe("onboarding", () => {
  it("cria empresa com configuração inicial e sem dados fictícios", async () => {
    const r = await asUser(db, owner, async (tx) =>
      one(tx.query<{ channels: number; brands: number; cats: number; sales: number; entries: number }>(
        `select (select count(*)::int from sales_channels where org_id = $1) channels,
                (select count(*)::int from brands where org_id = $1) brands,
                (select count(*)::int from financial_categories where org_id = $1) cats,
                (select count(*)::int from sales where org_id = $1) sales,
                (select count(*)::int from financial_entries where org_id = $1) entries`, [org])),
    );
    expect(r.channels).toBe(5);
    expect(r.brands).toBe(14);
    expect(r.cats).toBeGreaterThan(10);
    expect(r.sales).toBe(0);
    expect(r.entries).toBe(0);
  });
});

describe("isolamento entre empresas (RLS)", () => {
  it("usuário de outra empresa não enxerga nada da Bambolê", async () => {
    const r = await asUser(db, outsider, async (tx) =>
      one(tx.query<{ orgs: number; units: number; brands: number }>(
        `select (select count(*)::int from organizations where id = $1) orgs,
                (select count(*)::int from units where org_id = $1) units,
                (select count(*)::int from brands where org_id = $1) brands`, [org])),
    );
    expect(r).toEqual({ orgs: 0, units: 0, brands: 0 });
  });

  it("não consegue inserir dados na empresa alheia", async () => {
    await expect(
      asUser(db, outsider, (tx) => tx.query(`insert into brands (org_id, name) values ($1, 'Invasora')`, [org])),
    ).rejects.toThrow(/row-level security/);
  });

  it("não consegue abrir a Central de outra empresa", async () => {
    await expect(
      asUser(db, outsider, (tx) => tx.query(`select public.get_command_center($1)`, [org])),
    ).rejects.toThrow(/Acesso negado/);
  });
});

describe("vendas e financeiro integrados", () => {
  it("vendedor registra venda no cartão em 3x e o sistema gera 3 recebíveis líquidos de taxa", async () => {
    await asUser(db, owner, (tx) =>
      tx.query(`update organizations set card_fee_credit_pct = 4, card_credit_days = 30 where id = $1`, [org]));

    const saleId = await asUser(db, seller, async (tx) => {
      const brand = await one(tx.query<{ id: string }>(`select id from brands where org_id = $1 and name = 'Kyly'`, [org]));
      const r = await one(tx.query<{ id: string }>(`select public.register_sale($1::jsonb) as id`, [JSON.stringify({
        org_id: org, unit_id: unit, sold_at: "2026-11-10T15:00:00-03:00", payment_method: "cartao_credito",
        installments: 3, discount: 10,
        items: [
          { brand_id: brand.id, description: "Conjunto moletom", size: "6", quantity: 2, unit_price: 150, unit_cost: 70 },
        ],
      })]));
      return r.id;
    });

    const entries = await asUser(db, owner, async (tx) =>
      (await tx.query<{ amount: string; fee_amount: string; due_date: string; status: string }>(
        `select amount, fee_amount, due_date::text, status from financial_entries where sale_id = $1 order by installment_number`,
        [saleId])).rows,
    );
    expect(entries).toHaveLength(3);
    // total 290 / 3 = 96.67 + 96.67 + 96.66; taxa 4%
    const gross = entries.reduce((a, e) => a + Number(e.amount) + Number(e.fee_amount), 0);
    expect(gross).toBeCloseTo(290, 2);
    expect(entries[0]!.due_date).toBe("2026-12-10");
    expect(entries.every((e) => e.status === "pendente")).toBe(true);
  });

  it("vendedor NÃO enxerga o financeiro, mesmo tendo gerado os recebíveis", async () => {
    const r = await asUser(db, seller, async (tx) =>
      one(tx.query<{ n: number }>(`select count(*)::int n from financial_entries where org_id = $1`, [org])));
    expect(r.n).toBe(0);
  });

  it("venda à vista em PIX entra como recebida no saldo", async () => {
    await asUser(db, seller, (tx) =>
      tx.query(`select public.register_sale($1::jsonb)`, [JSON.stringify({
        org_id: org, unit_id: unit, sold_at: "2026-11-12T10:00:00-03:00", payment_method: "pix",
        items: [{ description: "Body bebê", quantity: 1, unit_price: 89.9 }],
      })]));
    const c = await asUser(db, owner, async (tx) =>
      (await one(tx.query<{ c: Record<string, any> }>(`select public.get_command_center($1, null, '2026-11-12') c`, [org]))).c);
    expect(Number(c.finance.balance)).toBeCloseTo(89.9, 2);
    expect(Number(c.sales.month)).toBeCloseTo(379.9, 2);
    expect(Number(c.sales.today)).toBeCloseTo(89.9, 2);
    expect(c.sales.month_count).toBe(2);
    // taxa arredondada por parcela: líquido + taxas = bruto
    expect(Number(c.finance.card_receivables) + Number(c.finance.card_fees_month)).toBeCloseTo(290, 2);
    expect(Number(c.finance.card_fees_month)).toBeCloseTo(11.61, 2);
  });

  it("rejeita desconto maior que o subtotal", async () => {
    await expect(asUser(db, seller, (tx) =>
      tx.query(`select public.register_sale($1::jsonb)`, [JSON.stringify({
        org_id: org, unit_id: unit, payment_method: "dinheiro", discount: 500,
        items: [{ description: "Meia", quantity: 1, unit_price: 20 }],
      })]))).rejects.toThrow(/Desconto inválido/);
  });

  it("colaborador não consegue registrar venda", async () => {
    await expect(asUser(db, helper, (tx) =>
      tx.query(`select public.register_sale($1::jsonb)`, [JSON.stringify({
        org_id: org, unit_id: unit, payment_method: "dinheiro",
        items: [{ description: "Meia", quantity: 1, unit_price: 20 }],
      })]))).rejects.toThrow(/Sem permissão/);
  });
});

describe("Central de Comando respeita permissões", () => {
  it("colaborador vê a Central sem vendas e sem financeiro (null, não zero)", async () => {
    const c = await asUser(db, helper, async (tx) =>
      (await one(tx.query<{ c: Record<string, any> }>(`select public.get_command_center($1) c`, [org]))).c);
    expect(c.sales).toBeNull();
    expect(c.finance).toBeNull();
    expect(c.access.sales).toBe(false);
  });

  it("financeiro vê o bloco financeiro", async () => {
    const c = await asUser(db, finance, async (tx) =>
      (await one(tx.query<{ c: Record<string, any> }>(`select public.get_command_center($1, null, '2026-11-12') c`, [org]))).c);
    expect(c.finance).not.toBeNull();
    expect(c.sales).not.toBeNull();
  });

  it("dívida vencida aparece em atraso e some ao ser baixada", async () => {
    const id = await asUser(db, finance, async (tx) =>
      (await one(tx.query<{ id: string }>(
        `insert into financial_entries (org_id, unit_id, kind, description, amount, due_date, competence_date)
         values ($1, $2, 'pagar', 'Aluguel novembro', 3500, '2026-11-05', '2026-11-01') returning id`, [org, unit]))).id);
    let c = await asUser(db, owner, async (tx) =>
      (await one(tx.query<{ c: Record<string, any> }>(`select public.get_command_center($1, null, '2026-11-12') c`, [org]))).c);
    expect(Number(c.finance.overdue_total)).toBe(3500);
    await asUser(db, finance, (tx) => tx.query(`select public.settle_entry($1, '2026-11-12')`, [id]));
    c = await asUser(db, owner, async (tx) =>
      (await one(tx.query<{ c: Record<string, any> }>(`select public.get_command_center($1, null, '2026-11-12') c`, [org]))).c);
    expect(Number(c.finance.overdue_total)).toBe(0);
    expect(Number(c.finance.balance)).toBeCloseTo(89.9 - 3500, 2);
  });

  it("vendas por marca rateiam o desconto da venda", async () => {
    const c = await asUser(db, owner, async (tx) =>
      (await one(tx.query<{ c: Record<string, any> }>(`select public.get_command_center($1, null, '2026-11-12') c`, [org]))).c);
    const kyly = c.sales.by_brand.find((b: { name: string }) => b.name === "Kyly");
    expect(Number(kyly.total)).toBeCloseTo(290, 2);
  });
});

describe("permissões e governança", () => {
  it("vendedor não pode se promover nem promover ninguém", async () => {
    await expect(asUser(db, seller, (tx) =>
      tx.query(`update memberships set role = 'administrador' where user_id = $1 and org_id = $2`, [seller, org]),
    )).resolves.toMatchObject({ affectedRows: 0 });
  });

  it("administrador não pode criar proprietário", async () => {
    const admin = await createUser(db, "admin@bambole.test");
    await asUser(db, owner, (tx) => tx.query(`select public.add_member($1, $2, 'administrador')`, [org, admin]));
    const newbie = await createUser(db, "novo@bambole.test");
    await expect(asUser(db, admin, (tx) =>
      tx.query(`select public.add_member($1, $2, 'proprietario')`, [org, newbie]))).rejects.toThrow(/Apenas proprietários/);
  });

  it("empresa nunca fica sem proprietário", async () => {
    const owner2 = await createUser(db, "socio@bambole.test");
    await asUser(db, owner, (tx) => tx.query(`select public.add_member($1, $2, 'proprietario')`, [org, owner2]));
    // sócio 2 tenta rebaixar a sócia 1: permitido (ainda resta 1)
    await asUser(db, owner2, (tx) =>
      tx.query(`update memberships set role = 'administrador' where user_id = $1 and org_id = $2`, [owner, org]));
    // agora o único proprietário tenta sair: bloqueado pela regra de "não altera o próprio perfil"
    await expect(asUser(db, owner2, (tx) =>
      tx.query(`update memberships set active = false where user_id = $1 and org_id = $2`, [owner2, org])))
      .rejects.toThrow(/próprio perfil/);
    // restaura
    await asUser(db, owner2, (tx) =>
      tx.query(`update memberships set role = 'proprietario' where user_id = $1 and org_id = $2`, [owner, org]));
  });

  it("exceção individual de permissão sobrepõe o perfil", async () => {
    const before = await asUser(db, seller, async (tx) =>
      (await one(tx.query<{ ok: boolean }>(`select public.has_perm($1, 'financeiro', 'view') ok`, [org]))).ok);
    expect(before).toBe(false);
    await asUser(db, owner, (tx) => tx.query(
      `insert into member_permissions (membership_id, permission_key, can_view)
       select id, 'financeiro', true from memberships where user_id = $1 and org_id = $2`, [seller, org]));
    const after = await asUser(db, seller, async (tx) =>
      (await one(tx.query<{ ok: boolean }>(`select public.has_perm($1, 'financeiro', 'view') ok`, [org]))).ok);
    expect(after).toBe(true);
  });

  it("matriz do proprietário não é editável", async () => {
    await expect(asUser(db, owner, (tx) => tx.query(
      `insert into role_permissions (org_id, role, permission_key, can_view) values ($1, 'proprietario', 'socios', false)`,
      [org]))).rejects.toThrow(/acesso total/);
  });
});

describe("auditoria", () => {
  it("registra alterações com autor e campos alterados", async () => {
    await asUser(db, owner, (tx) => tx.query(`update organizations set phone = '(16) 99631-8378' where id = $1`, [org]));
    const log = await asUser(db, owner, async (tx) =>
      one(tx.query<{ actor_id: string; changed: string[] }>(
        `select actor_id, changed from audit_logs where table_name = 'organizations' and action = 'UPDATE'
         order by id desc limit 1`)));
    expect(log.actor_id).toBe(owner);
    expect(log.changed).toEqual(["phone"]);
  });

  it("vendedor não lê a auditoria e ninguém consegue apagá-la", async () => {
    const n = await asUser(db, seller, async (tx) =>
      (await one(tx.query<{ n: number }>(`select count(*)::int n from audit_logs`))).n);
    expect(n).toBe(0);
    const del = await asUser(db, owner, (tx) => tx.query(`delete from audit_logs`));
    expect(del.affectedRows).toBe(0);
  });
});

describe("tarefas, notificações e LGPD", () => {
  it("tarefa atribuída notifica a pessoa e ela vê a tarefa mesmo sem módulo Agenda completo", async () => {
    await asUser(db, owner, (tx) => tx.query(
      `insert into tasks (org_id, title, priority, assigned_to) values ($1, 'Conferir vitrine', 'alta', $2)`, [org, seller]));
    const r = await asUser(db, seller, async (tx) =>
      one(tx.query<{ t: number; n: number }>(
        `select (select count(*)::int from tasks where org_id = $1) t,
                (select count(*)::int from notifications where user_id = $2) n`, [org, seller])));
    expect(r.t).toBe(1);
    expect(r.n).toBe(1);
  });

  it("anonimização remove dados pessoais e mantém o histórico", async () => {
    const id = await asUser(db, owner, async (tx) =>
      (await one(tx.query<{ id: string }>(
        `insert into customers (org_id, name, phone, marketing_consent) values ($1, 'Maria Cliente', '16999990000', true) returning id`,
        [org]))).id);
    await asUser(db, owner, (tx) => tx.query(`select public.anonymize_customer($1)`, [id]));
    const c = await asUser(db, owner, async (tx) =>
      one(tx.query<{ name: string; phone: string | null; marketing_consent: boolean }>(
        `select name, phone, marketing_consent from customers where id = $1`, [id])));
    expect(c).toEqual({ name: "Cliente anonimizado", phone: null, marketing_consent: false });
  });

  it("busca global só retorna o que o usuário pode ver", async () => {
    const forOwner = await asUser(db, owner, async (tx) =>
      (await tx.query(`select * from public.global_search($1, 'Aluguel')`, [org])).rows);
    const forSeller = await asUser(db, seller, async (tx) =>
      (await tx.query(`select * from public.global_search($1, 'Aluguel')`, [org])).rows);
    expect(forOwner.length).toBe(1);
    // vendedor recebeu exceção de "ver financeiro" no teste anterior; removemos para checar
    await asUser(db, owner, (tx) => tx.query(
      `delete from member_permissions where membership_id = (select id from memberships where user_id = $1 and org_id = $2)`,
      [seller, org]));
    const forSeller2 = await asUser(db, seller, async (tx) =>
      (await tx.query(`select * from public.global_search($1, 'Aluguel')`, [org])).rows);
    expect(forSeller.length).toBe(1);
    expect(forSeller2.length).toBe(0);
  });
});
