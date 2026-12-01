import { describe, it, expect, beforeAll } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { createTestDb, createUser, asUser } from "./setup";

let db: PGlite;
let owner: string, ger: string, ana: string, bia: string, fin: string, org: string, unit: string;
let eAna: string, eBia: string, sAna: string, sBia: string, roleVend: string, roleCaixa: string;
type Row = Record<string, any>;
const q1 = async (tx: Transaction, sql: string, p: unknown[] = []) => (await tx.query<Row>(sql, p)).rows[0]!;
const qa = async (tx: Transaction, sql: string, p: unknown[] = []) => (await tx.query<Row>(sql, p)).rows;
const as = <T>(u: string, fn: (tx: Transaction) => Promise<T>) => asUser(db, u, fn);
const count = (u: string, sql: string, p: unknown[] = []) => as(u, async (tx) => (await q1(tx, `select count(*)::int n from (${sql}) x`, p)).n as number);
const notifs = (u: string, like: string) => count(u, `select 1 from notifications where user_id = $1 and title like $2`, [u, like]);

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dona@rh.test", "Dona");
  ger = await createUser(db, "ger@rh.test", "Gerente");
  ana = await createUser(db, "ana@rh.test", "Ana");
  bia = await createUser(db, "bia@rh.test", "Bia");
  fin = await createUser(db, "fin@rh.test", "Fin");
  org = await as(owner, async (tx) => (await q1(tx, `select public.create_organization('Bambolê RH') id`)).id);
  await as(owner, async (tx) => {
    await tx.query(`select public.add_member($1, $2, 'administrador')`, [org, ger]);
    await tx.query(`select public.add_member($1, $2, 'vendedor')`, [org, ana]);
    await tx.query(`select public.add_member($1, $2, 'colaborador')`, [org, bia]);
    await tx.query(`select public.add_member($1, $2, 'financeiro')`, [org, fin]);
    unit = (await q1(tx, `select id from units where org_id = $1`, [org])).id;
    roleVend = (await q1(tx, `insert into job_roles (org_id, name, responsibilities) values ($1, 'Vendedora', '{Atender clientes,Organizar araras}') returning id`, [org])).id;
    roleCaixa = (await q1(tx, `insert into job_roles (org_id, name) values ($1, 'Caixa') returning id`, [org])).id;
    sAna = (await q1(tx, `insert into sellers (org_id, name, user_id, commission_pct, commission_bonus_pct) values ($1, 'Ana', $2, 3, 1) returning id`, [org, ana])).id;
    sBia = (await q1(tx, `insert into sellers (org_id, name, user_id, commission_pct) values ($1, 'Bia', $2, 2) returning id`, [org, bia])).id;
    eAna = (await q1(tx, `insert into employees (org_id, unit_id, user_id, seller_id, full_name, job_role_id, hire_date) values ($1, $2, $3, $4, 'Ana Souza', $5, '2025-03-01') returning id`, [org, unit, ana, sAna, roleVend])).id;
    eBia = (await q1(tx, `insert into employees (org_id, unit_id, user_id, seller_id, full_name, job_role_id) values ($1, $2, $3, $4, 'Bia Lima', $5) returning id`, [org, unit, bia, sBia, roleCaixa])).id;
  });
});

describe("ficha e dados confidenciais", () => {
  it("toda a equipe vê o diretório profissional, mas dados pessoais só a própria pessoa e quem tem permissão", async () => {
    await as(ana, (tx) => tx.query(`insert into employee_private (employee_id, cpf, personal_phone, emergency_name) values ($1, '12345678901', '16999990000', 'Mãe')`, [eAna]));
    expect(await count(bia, `select 1 from employees where org_id = $1`, [org])).toBe(2);
    expect(await count(bia, `select 1 from employee_private`)).toBe(0);
    expect(await count(fin, `select 1 from employee_private`)).toBe(0);
    expect(await count(ana, `select 1 from employee_private`)).toBe(1);
    expect(await count(ger, `select 1 from employee_private`)).toBe(1);
    await expect(as(bia, (tx) => tx.query(`insert into employee_private (employee_id, cpf) values ($1, '11111111111')`, [eAna]))).rejects.toThrow(/row-level security/);
  });

  it("a auditoria das tabelas confidenciais não guarda os valores", async () => {
    const logs = await as(owner, (tx) => qa(tx, `select new_data::text t from audit_logs where table_name = 'employee_private'`));
    expect(logs.length).toBe(1);
    expect(logs[0]!.t).not.toContain("12345678901");
    expect(logs[0]!.t).toContain("redigido");
  });

  it("salário: a própria pessoa e quem tem remuneração (financeiro); vendedora não vê o das colegas", async () => {
    await as(fin, (tx) => tx.query(`insert into employee_compensation (employee_id, valid_from, base_salary) values ($1, '2026-01-01', 2100), ($2, '2026-01-01', 1900)`, [eAna, eBia]));
    expect(await count(ana, `select 1 from employee_compensation`)).toBe(1);
    expect(await count(fin, `select 1 from employee_compensation`)).toBe(2);
    await expect(as(ana, (tx) => tx.query(`insert into employee_compensation (employee_id, valid_from, base_salary) values ($1, '2026-06-01', 9000)`, [eAna]))).rejects.toThrow(/row-level security/);
  });
});

describe("escalas e jornada administrativa", () => {
  it("turnos não se sobrepõem e folga ocupa o dia", async () => {
    await as(ger, (tx) => tx.query(`insert into shifts (employee_id, day, starts_at, ends_at, break_minutes) values ($1, '2026-11-24', '09:00', '18:00', 60)`, [eAna]));
    await expect(as(ger, (tx) => tx.query(`insert into shifts (employee_id, day, starts_at, ends_at) values ($1, '2026-11-24', '17:00', '20:00')`, [eAna]))).rejects.toThrow(/conflita/);
    await expect(as(ger, (tx) => tx.query(`insert into shifts (employee_id, day, kind) values ($1, '2026-11-24', 'folga')`, [eAna]))).rejects.toThrow(/conflita/);
    await expect(as(ana, (tx) => tx.query(`insert into shifts (employee_id, day, kind) values ($1, '2026-11-25', 'folga')`, [eAna]))).rejects.toThrow(/row-level security/);
  });

  it("cada pessoa registra só a própria jornada, na hora atual e na sequência certa", async () => {
    await expect(as(ana, (tx) => tx.query(`insert into time_entries (employee_id, kind) values ($1, 'entrada')`, [eBia]))).rejects.toThrow(/própria jornada|row-level/);
    await expect(as(ana, (tx) => tx.query(`insert into time_entries (employee_id, kind) values ($1, 'saida')`, [eAna]))).rejects.toThrow(/Sequência inválida/);
    const r = await as(ana, (tx) => q1(tx, `insert into time_entries (employee_id, kind, at) values ($1, 'entrada', '2020-01-01 08:00-03') returning (now() - at) < interval '1 minute' recent`, [eAna]));
    expect(r.recent).toBe(true);
    await expect(as(ana, (tx) => tx.query(`insert into time_entries (employee_id, kind) values ($1, 'fim_intervalo')`, [eAna]))).rejects.toThrow(/Sequência inválida/);
  });

  it("registros não são editados nem apagados; a gestão anula com motivo e lança ajuste com motivo", async () => {
    const id = await as(ana, async (tx) => (await q1(tx, `select id from time_entries where employee_id = $1`, [eAna])).id);
    await expect(as(ger, (tx) => tx.query(`update time_entries set at = at - interval '1 hour' where id = $1`, [id]))).rejects.toThrow(/não são editados/);
    await as(ger, (tx) => tx.query(`delete from time_entries where id = $1`, [id]));
    expect(await count(ger, `select 1 from time_entries where id = $1`, [id])).toBe(1);
    await expect(as(ger, (tx) => tx.query(`update time_entries set void_reason = 'x' where id = $1`, [id]))).rejects.toThrow();
    await as(ger, (tx) => tx.query(`update time_entries set void_reason = 'Registro em duplicidade' where id = $1`, [id]));
    await expect(as(ana, (tx) => tx.query(`insert into time_entries (employee_id, kind, source, reason, at) values ($1, 'entrada', 'ajuste', 'Esqueci de bater', now())`, [eAna]))).rejects.toThrow(/gestão/);
    await expect(as(ger, (tx) => tx.query(`insert into time_entries (employee_id, kind, source, at) values ($1, 'entrada', 'ajuste', now())`, [eAna]))).rejects.toThrow();
  });

  it("a jornada consolidada compara escala x registros e marca dia incompleto e ajustado", async () => {
    await as(ger, async (tx) => {
      for (const [k, h] of [["entrada", "09:02"], ["inicio_intervalo", "12:00"], ["fim_intervalo", "13:00"], ["saida", "18:10"]])
        await tx.query(`insert into time_entries (employee_id, kind, source, reason, at) values ($1, $2, 'ajuste', 'Lançado a partir da folha de papel', ('2026-11-24 ' || $3 || '-03')::timestamptz)`, [eAna, k, h]);
      await tx.query(`insert into time_entries (employee_id, kind, source, reason, at) values ($1, 'entrada', 'ajuste', 'Lançado a partir da folha de papel', '2026-11-23 09:00-03')`, [eAna]);
    });
    const rows = await as(ana, (tx) => qa(tx, `select day::text, scheduled_min, worked_min, incomplete, adjusted from get_timesheet($1, '2026-11-23', '2026-11-24')`, [eAna]));
    expect(rows).toEqual([
      { day: "2026-11-23", scheduled_min: 0, worked_min: 0, incomplete: true, adjusted: true },
      { day: "2026-11-24", scheduled_min: 480, worked_min: 488, incomplete: false, adjusted: true },
    ]);
    await expect(as(bia, (tx) => tx.query(`select * from get_timesheet($1, '2026-11-23', '2026-11-24')`, [eAna]))).rejects.toThrow(/Sem permissão/);
  });
});

describe("folgas e férias", () => {
  let req: string;
  it("pedido avisa a gestão; colaborador não aprova; aprovação avisa o colaborador", async () => {
    req = await as(ana, async (tx) => (await q1(tx, `insert into time_off_requests (employee_id, kind, starts_on, ends_on, status) values ($1, 'ferias', '2027-01-04', '2027-01-18', 'aprovado') returning id, status`, [eAna])).id);
    expect(await as(ana, async (tx) => (await q1(tx, `select status, days from time_off_requests where id = $1`, [req])))).toEqual({ status: "solicitado", days: 15 });
    expect(await notifs(ger, "Férias solicitada%")).toBe(1);
    expect(await notifs(owner, "Férias solicitada%")).toBe(1);
    expect(await notifs(bia, "Férias solicitada%")).toBe(0);
    await expect(as(ana, (tx) => tx.query(`update time_off_requests set status = 'aprovado' where id = $1`, [req]))).rejects.toThrow(/Somente a gestão/);
    await as(ger, (tx) => tx.query(`update time_off_requests set status = 'aprovado', decision_note = 'Boas férias' where id = $1`, [req]));
    expect(await notifs(ana, "Férias aprovada")).toBe(1);
    expect(await count(bia, `select 1 from time_off_requests`)).toBe(0);
  });
  it("não aprova ausência sobreposta e o colaborador pode cancelar pedido pendente", async () => {
    const r2 = await as(ana, async (tx) => (await q1(tx, `insert into time_off_requests (employee_id, kind, starts_on, ends_on) values ($1, 'folga', '2027-01-10', '2027-01-10') returning id`, [eAna])).id);
    await expect(as(ger, (tx) => tx.query(`update time_off_requests set status = 'aprovado' where id = $1`, [r2]))).rejects.toThrow(/Já existe ausência aprovada/);
    await as(ana, (tx) => tx.query(`update time_off_requests set status = 'cancelado' where id = $1`, [r2]));
    expect(await as(ger, async (tx) => (await q1(tx, `select status from time_off_requests where id = $1`, [r2])).status)).toBe("cancelado");
  });
});

describe("metas individuais", () => {
  it("colaborador atualiza só o progresso da própria meta", async () => {
    const g = await as(ger, async (tx) => (await q1(tx, `insert into employee_goals (employee_id, title, target_value) values ($1, 'Concluir trilha de atendimento', 1) returning id`, [eAna])).id);
    await as(ana, (tx) => tx.query(`update employee_goals set current_value = 1, progress_note = 'Feito' where id = $1`, [g]));
    await expect(as(ana, (tx) => tx.query(`update employee_goals set target_value = 0.5 where id = $1`, [g]))).rejects.toThrow(/só o progresso/);
    expect(await count(bia, `select 1 from employee_goals`)).toBe(0);
  });
});

describe("desempenho comercial e comissões", () => {
  beforeAll(async () => {
    await as(owner, async (tx) => {
      const sale = (body: Row) => q1(tx, `select public.register_sale($1::jsonb) id`, [JSON.stringify({ org_id: org, unit_id: unit, payment_method: "pix", ...body })]);
      const s1 = await sale({ salesperson_id: sAna, sold_at: "2026-10-10T15:00:00-03:00", items: [{ description: "Vestido", quantity: 2, unit_price: 500 }] });
      await sale({ salesperson_id: sAna, sold_at: "2026-10-11T15:00:00-03:00", items: [{ description: "Body", quantity: 1, unit_price: 600 }] });
      await sale({ salesperson_id: sBia, sold_at: "2026-10-10T16:00:00-03:00", items: [{ description: "Meia", quantity: 4, unit_price: 50 }] });
      await tx.query(`insert into commercial_goals (org_id, period_type, period_start, dimension, seller_id, amount) values ($1, 'mes', '2026-10-01', 'vendedor', $2, 1400)`, [org, sAna]);
      await tx.query(`insert into seller_attendances (seller_id, day, attendances) values ($1, '2026-10-10', 4), ($1, '2026-10-11', 1)`, [sAna]);
      await tx.query(`select 1`);
      (globalThis as Row).s1 = s1.id;
    });
    await db.query(`insert into sale_returns (org_id, unit_id, sale_id, kind, return_date, value) values ($1, $2, $3, 'devolucao', '2026-10-20', 100)`, [org, unit, (globalThis as Row).s1]);
  });

  it("calcula faturamento, ticket, peças por atendimento, conversão e metas por vendedor", async () => {
    const p = await as(owner, async (tx) => (await q1(tx, `select get_team_performance($1, '2026-10-01', '2026-10-31') r`, [org])).r);
    const a = p.vendedores.find((v: Row) => v.nome === "Ana");
    expect(a).toMatchObject({ faturamento: 1600, vendas: 2, ticket_medio: 800, pecas: 3, pecas_por_atendimento: 1.5, atendimentos: 5, conversao: 40, meta: 1400, atingimento: 114.3, metas_mensais: 1, metas_atingidas: 1, comissao_estimada: 48 });
    expect(p.evolucao.filter((e: Row) => e.nome === "Ana" && e.mes === "2026-10")[0]).toMatchObject({ faturamento: 1600, vendas: 2 });
  });

  it("sem acesso ao Comercial vê só o próprio desempenho; comissão alheia nunca aparece sem permissão", async () => {
    const pb = await as(bia, async (tx) => (await q1(tx, `select get_team_performance($1, '2026-10-01', '2026-10-31') r`, [org])).r);
    expect(pb.vendedores.map((v: Row) => v.nome)).toEqual(["Bia"]);
    const p = await as(ana, async (tx) => (await q1(tx, `select get_team_performance($1, '2026-10-01', '2026-10-31') r`, [org])).r);
    expect(p.vendedores.find((v: Row) => v.nome === "Ana").comissao_estimada).toBe(48);
    expect(p.vendedores.find((v: Row) => v.nome === "Bia").comissao_estimada).toBeNull();
    const c = await as(ana, (tx) => qa(tx, `select seller_name from compute_commissions($1, '2026-10-01')`, [org]));
    expect(c.map((r) => r.seller_name)).toEqual(["Ana"]);
  });

  it("comissão: base líquida de devoluções, bônus ao bater a meta, fechamento gera conta a pagar e só reabre se não paga", async () => {
    const c = await as(fin, async (tx) => (await q1(tx, `select * from compute_commissions($1, '2026-10-01') where seller_name = 'Ana'`, [org])));
    expect(c).toMatchObject({ gross_sales: "1600.00", returns_value: "100.00", base_value: "1500.00", commission_value: "45.00", goal_met: true, bonus_value: "15.00", total_value: "60.00" });
    await expect(as(ana, (tx) => tx.query(`select close_commission($1, $2, '2026-10-01', null)`, [org, sAna]))).rejects.toThrow(/Sem permissão/);
    await expect(as(fin, (tx) => tx.query(`select close_commission($1, $2, date_trunc('month', now())::date, null)`, [org, sAna]))).rejects.toThrow(/meses encerrados/);
    const id = await as(fin, async (tx) => (await q1(tx, `select close_commission($1, $2, '2026-10-01', '2026-11-05') id`, [org, sAna])).id);
    const fe = await as(fin, (tx) => q1(tx, `select fe.amount::float, fe.status, fe.description from commission_closings cc join financial_entries fe on fe.id = cc.financial_entry_id where cc.id = $1`, [id]));
    expect(fe).toEqual({ amount: 60, status: "pendente", description: "Comissão Ana — 10/2026" });
    expect(await notifs(ana, "Comissão de 10/2026 fechada")).toBe(1);
    await expect(as(fin, (tx) => tx.query(`select close_commission($1, $2, '2026-10-01', null)`, [org, sAna]))).rejects.toThrow(/já foi fechada/);
    await db.query(`update financial_entries set status = 'pago', paid_at = '2026-11-05', paid_amount = 60 where id = (select financial_entry_id from commission_closings where id = $1)`, [id]);
    await expect(as(fin, (tx) => tx.query(`select reopen_commission($1)`, [id]))).rejects.toThrow(/já foi paga/);
    const bia2 = await as(fin, async (tx) => (await q1(tx, `select close_commission($1, $2, '2026-10-01', '2026-11-05') id`, [org, sBia])).id);
    await as(fin, (tx) => tx.query(`select reopen_commission($1)`, [bia2]));
    expect(await count(fin, `select 1 from financial_entries where description like 'Comissão Bia%'`)).toBe(0);
  });
});

describe("Universidade Bambolê", () => {
  let track: string, lesson: string, ass: string;
  it("trilha em rascunho só para editores; gabarito nunca chega a quem faz a prova", async () => {
    await as(ger, async (tx) => {
      track = (await q1(tx, `insert into training_tracks (org_id, category, title) values ($1, 'atendimento', 'Atendimento encantador') returning id`, [org])).id;
      lesson = (await q1(tx, `insert into training_lessons (track_id, kind, title, body) values ($1, 'texto', 'Recepção', 'Cumprimente em até 10 segundos') returning id`, [track])).id;
      ass = (await q1(tx, `insert into training_assessments (track_id, pass_pct, questions) values ($1, 50, $2::jsonb) returning id`, [track,
        JSON.stringify([{ q: "Em quanto tempo cumprimentar?", options: ["10 s", "1 min"], correct: 0 }, { q: "Pergunte a idade da criança?", options: ["Sim", "Não"], correct: 0 }])])).id;
    });
    expect(await count(ana, `select 1 from training_tracks`)).toBe(0);
    await as(ger, (tx) => tx.query(`update training_tracks set published = true where id = $1`, [track]));
    expect(await count(ana, `select 1 from training_lessons`)).toBe(1);
    expect(await count(ana, `select 1 from training_assessments`)).toBe(0);
    const a = await as(ana, async (tx) => (await q1(tx, `select get_assessment($1) a`, [track])).a);
    expect(JSON.stringify(a)).not.toContain("correct");
    expect(a.questions).toHaveLength(2);
    await expect(as(ger, (tx) => tx.query(`update training_assessments set questions = '[{"q":"Sem gabarito","options":["a","b"]}]' where id = $1`, [ass]))).rejects.toThrow(/alternativa correta/);
  });
  it("corrige no servidor, registra a tentativa e o progresso da aula", async () => {
    const r = await as(ana, async (tx) => (await q1(tx, `select submit_assessment($1, '{0,1}') r`, [ass])).r);
    expect(r).toEqual({ score_pct: 50, passed: true, acertos: 1, total: 2, erradas: [2] });
    await expect(as(ana, (tx) => tx.query(`select submit_assessment($1, '{0}')`, [ass]))).rejects.toThrow(/todas as questões/);
    await as(ana, (tx) => tx.query(`insert into training_progress (lesson_id, user_id) values ($1, $2)`, [lesson, ana]));
    expect(await count(ger, `select 1 from training_attempts where user_id = $1`, [ana])).toBe(1);
    expect(await count(bia, `select 1 from training_attempts`)).toBe(0);
    await expect(as(ana, (tx) => tx.query(`insert into training_attempts (org_id, assessment_id, answers, score_pct, passed) values ($1, $2, '[]', 100, true)`, [org, ass]))).rejects.toThrow(/row-level security/);
  });
  it("atribuir trilha avisa a pessoa", async () => {
    await as(ger, (tx) => tx.query(`insert into training_assignments (track_id, user_id, due_on) values ($1, $2, '2026-12-15')`, [track, bia]));
    expect(await notifs(bia, "Novo treinamento:%")).toBe(1);
  });
});

describe("avaliações de desempenho", () => {
  it("rascunho é invisível ao avaliado; compartilhada avisa; avaliado só registra ciência e comentário", async () => {
    const id = await as(ger, async (tx) => (await q1(tx, `insert into performance_reviews (employee_id, period_label, scores) values ($1, '2º semestre 2026', '{"atendimento":5,"organizacao":4}') returning id, overall`, [eAna])).id);
    expect(await count(ana, `select 1 from performance_reviews`)).toBe(0);
    await as(ger, (tx) => tx.query(`update performance_reviews set status = 'compartilhada' where id = $1`, [id]));
    expect(await notifs(ana, "Sua avaliação foi compartilhada")).toBe(1);
    expect(await as(ana, async (tx) => Number((await q1(tx, `select overall from performance_reviews where id = $1`, [id])).overall))).toBe(4.5);
    await as(ana, (tx) => tx.query(`update performance_reviews set employee_ack_at = now(), employee_comment = 'Combinado' where id = $1`, [id]));
    await expect(as(ana, (tx) => tx.query(`update performance_reviews set scores = '{"atendimento":5,"organizacao":5}' where id = $1`, [id]))).rejects.toThrow(/apenas registrar ciência/);
    await expect(as(ger, (tx) => tx.query(`insert into performance_reviews (employee_id, period_label, scores) values ($1, 'x2', '{"a":6}')`, [eBia]))).rejects.toThrow(/1 a 5/);
    expect(await count(bia, `select 1 from performance_reviews`)).toBe(0);
  });
});

describe("documentos", () => {
  it("atestado é sempre confidencial; colega e gestão sem permissão não veem; o titular vê se liberado", async () => {
    const path = (n: string) => `${org}/${eAna}/${n}`;
    await as(ger, (tx) => tx.query(`insert into employee_documents (employee_id, category, title, storage_path, file_name, confidential) values
      ($1, 'atestado', 'Atestado', $2, 'a.pdf', false), ($1, 'certificado', 'Curso de vendas', $3, 'c.pdf', false), ($1, 'contrato', 'Contrato', $4, 'k.pdf', true)`, [eAna, path("a.pdf"), path("c.pdf"), path("k.pdf")]));
    expect(await as(ger, async (tx) => (await q1(tx, `select confidential from employee_documents where category = 'atestado'`)).confidential)).toBe(true);
    expect(await count(ana, `select 1 from employee_documents`)).toBe(3);
    expect(await count(bia, `select 1 from employee_documents`)).toBe(0);
    await expect(as(bia, (tx) => tx.query(`insert into employee_documents (employee_id, category, title, storage_path, file_name) values ($1, 'outro', 'x', $2, 'x')`, [eAna, path("x")]))).rejects.toThrow(/row-level security/);
    await expect(as(ger, (tx) => tx.query(`insert into employee_documents (employee_id, category, title, storage_path, file_name) values ($1, 'outro', 'x', $2, 'x')`, [eAna, `${org}/${eBia}/x`]))).rejects.toThrow(/Caminho/);
    expect(await as(bia, async (tx) => (await q1(tx, `select public.hr_doc_visible($1) v`, [path("k.pdf")])).v)).toBe(false);
    expect(await as(ana, async (tx) => (await q1(tx, `select public.hr_doc_visible($1) v`, [path("k.pdf")])).v)).toBe(true);
  });
});

describe("comunicados", () => {
  it("público por cargo: só quem é do cargo vê e é avisado; leitura registrada", async () => {
    const id = await as(ger, async (tx) => (await q1(tx, `insert into announcements (org_id, title, body, audience, role_ids, requires_ack, published_at) values ($1, 'Nova regra de trocas', 'Trocas em até 30 dias', 'cargos', $2::uuid[], true, now()) returning id`, [org, [roleVend]])).id);
    expect(await notifs(ana, "Comunicado:%")).toBe(1);
    expect(await notifs(bia, "Comunicado:%")).toBe(0);
    expect(await count(ana, `select 1 from announcements`)).toBe(1);
    expect(await count(bia, `select 1 from announcements`)).toBe(0);
    await as(ana, (tx) => tx.query(`insert into announcement_reads (announcement_id, acknowledged_at) values ($1, now())`, [id]));
    await expect(as(bia, (tx) => tx.query(`insert into announcement_reads (announcement_id) values ($1)`, [id]))).rejects.toThrow(/indisponível/);
    expect(await count(ger, `select 1 from announcement_reads where acknowledged_at is not null`)).toBe(1);
  });
});

describe("checklists operacionais", () => {
  let tpl: string, run: string;
  it("gera a execução agendada uma vez por dia, com os itens do modelo", async () => {
    await as(ger, async (tx) => {
      tpl = (await q1(tx, `insert into checklist_templates (org_id, name, category, weekdays, due_time, assignee_user_id) values ($1, 'Abertura da loja', 'abertura', '{1,2,3,4,5,6,7}', '09:30', $2) returning id`, [org, ana])).id;
      await tx.query(`insert into checklist_template_items (template_id, text, required, position) values ($1, 'Ligar luzes e som', true, 1), ($1, 'Conferir troco', true, 2), ($1, 'Foto da vitrine', false, 3)`, [tpl]);
    });
    expect(await as(bia, async (tx) => (await q1(tx, `select generate_checklist_runs($1, '2026-12-01') n`, [org])).n)).toBe(1);
    expect(await as(bia, async (tx) => (await q1(tx, `select generate_checklist_runs($1, '2026-12-01') n`, [org])).n)).toBe(0);
    expect(await db.query(`select generate_checklist_runs(null, '2026-12-02')`).then((r) => (r.rows[0] as Row).generate_checklist_runs)).toBe(1);
    run = await as(ana, async (tx) => (await q1(tx, `select id from checklist_runs where day = '2026-12-01'`)).id);
    expect(await count(ana, `select 1 from checklist_run_items where run_id = $1`, [run])).toBe(3);
  });
  it("só o responsável ou a gestão executa; concluir exige obrigatórios; não realizado exige motivo", async () => {
    await as(bia, (tx) => tx.query(`update checklist_run_items set done = true where run_id = $1`, [run]));
    expect(await count(ana, `select 1 from checklist_run_items where run_id = $1 and done`, [run])).toBe(0);
    await as(ana, (tx) => tx.query(`update checklist_run_items set done = true where run_id = $1 and position = 1`, [run]));
    expect(await as(ana, async (tx) => (await q1(tx, `select status from checklist_runs where id = $1`, [run])).status)).toBe("em_andamento");
    await expect(as(ana, (tx) => tx.query(`update checklist_runs set status = 'concluido' where id = $1`, [run]))).rejects.toThrow(/obrigatórios/);
    await as(ana, (tx) => tx.query(`update checklist_run_items set done = true where run_id = $1 and position = 2`, [run]));
    await as(ana, (tx) => tx.query(`update checklist_runs set status = 'concluido' where id = $1`, [run]));
    expect(await as(ger, async (tx) => (await q1(tx, `select completed_by from checklist_runs where id = $1`, [run])).completed_by)).toBe(ana);
    await expect(as(ana, (tx) => tx.query(`update checklist_run_items set note = 'x' where run_id = $1 and position = 3`, [run]))).rejects.toThrow(/encerrado/);
    const r2 = await as(ana, async (tx) => (await q1(tx, `select id from checklist_runs where day = '2026-12-02'`)).id);
    await expect(as(ana, (tx) => tx.query(`update checklist_runs set status = 'nao_realizado' where id = $1`, [r2]))).rejects.toThrow(/motivo/);
  });
  it("sob demanda: iniciar avisa o responsável escolhido", async () => {
    const t2 = await as(ger, async (tx) => (await q1(tx, `insert into checklist_templates (org_id, name, category, schedule) values ($1, 'Recebimento de mercadorias', 'recebimento', 'sob_demanda') returning id`, [org])).id);
    await as(ger, (tx) => tx.query(`select start_checklist($1, null, $2)`, [t2, bia]));
    expect(await notifs(bia, "Checklist para você:%")).toBe(1);
    await expect(as(bia, (tx) => tx.query(`insert into checklist_runs (org_id, name, category, day) values ($1, 'x', 'outro', current_date)`, [org]))).rejects.toThrow(/row-level security/);
  });
});
