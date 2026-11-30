import { describe, it, expect, beforeAll } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { createTestDb, createUser, asUser } from "./setup";

let db: PGlite;
let owner: string, ana: string, bia: string, org: string;
type Row = Record<string, any>;
const q1 = async (tx: Transaction, sql: string, p: unknown[] = []) => (await tx.query<Row>(sql, p)).rows[0]!;
const qa = async (tx: Transaction, sql: string, p: unknown[] = []) => (await tx.query<Row>(sql, p)).rows;
const asOwner = <T>(fn: (tx: Transaction) => Promise<T>) => asUser(db, owner, fn);
const task = (user: string, body: Row) => asUser(db, user, async (tx) => (await q1(tx,
  `insert into tasks (org_id, title, status, assigned_to, due_date, recurrence, parent_id, department) values ($1, $2, coalesce($3, 'a_fazer'), $4, $5::date, $6::jsonb, $7, $8) returning id`,
  [org, body.title, body.status ?? null, body.assigned ?? null, body.due ?? null, body.recurrence ? JSON.stringify(body.recurrence) : null, body.parent ?? null, body.department ?? null])).id as string);
const setStatus = (user: string, id: string, status: string) => asUser(db, user, (tx) => tx.query(`update tasks set status = $2 where id = $1`, [id, status]));
const notifs = (user: string, title: string) => asUser(db, user, async (tx) => (await q1(tx, `select count(*)::int n from notifications where user_id = $1 and title like $2`, [user, title])).n as number);

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dona@prod.test", "Dona");
  ana = await createUser(db, "ana@prod.test", "Ana");
  bia = await createUser(db, "bia@prod.test", "Bia");
  org = await asOwner(async (tx) => (await q1(tx, `select public.create_organization('Bambolê Produtividade') id`)).id);
  await asOwner(async (tx) => {
    await tx.query(`select public.add_member($1, $2, 'vendedor')`, [org, ana]);
    await tx.query(`select public.add_member($1, $2, 'marketing')`, [org, bia]);
  });
});

describe("recorrência", () => {
  it("calcula a próxima ocorrência diária, semanal por dias, mensal no fim do mês e respeita o fim da série", async () => {
    const r = await asOwner((tx) => q1(tx, `select
      public.next_occurrence('{"freq":"daily","interval":2}', '2026-12-01')::text d,
      public.next_occurrence('{"freq":"weekly","weekdays":[1,4]}', '2026-12-01')::text w,
      public.next_occurrence('{"freq":"weekly","weekdays":[1,4]}', '2026-12-03')::text w2,
      public.next_occurrence('{"freq":"monthly","monthday":31}', '2027-01-31')::text m,
      public.next_occurrence('{"freq":"yearly"}', '2026-12-25')::text y,
      public.next_occurrence('{"freq":"daily","until":"2026-12-01"}', '2026-12-01')::text u`));
    expect(r).toEqual({ d: "2026-12-03", w: "2026-12-03", w2: "2026-12-07", m: "2027-02-28", y: "2027-12-25", u: null });
  });

  it("concluir rotina gera a próxima com checklist zerado, sem duplicar ao reconcluir", async () => {
    const t = await task(owner, { title: "Fechamento de caixa", due: "2026-12-01", recurrence: { freq: "daily" }, assigned: ana });
    await asOwner((tx) => tx.query(`insert into task_checklist_items (org_id, task_id, text, done) values ($1, $2, 'Conferir sangria', true)`, [org, t]));
    await setStatus(owner, t, "concluida");
    const next = await asOwner((tx) => qa(tx, `select id, due_date::text due_date, status, source, assigned_to, (select count(*)::int from task_checklist_items c where c.task_id = t.id and not c.done) open_items
      from tasks t where series_id = (select series_id from tasks where id = $1) and id <> $1`, [t]));
    expect(next).toEqual([expect.objectContaining({ due_date: "2026-12-02", status: "a_fazer", source: "recorrente", assigned_to: ana, open_items: 1 })]);
    await setStatus(owner, t, "a_fazer");
    await setStatus(owner, t, "concluida");
    const n = await asOwner(async (tx) => (await q1(tx, `select count(*)::int n from tasks where series_id = (select series_id from tasks where id = $1)`, [t])).n);
    expect(n).toBe(2);
  });
});

describe("dependências e subtarefas", () => {
  it("tarefa bloqueada não avança; dependência circular é recusada; liberação notifica o responsável", async () => {
    const a = await task(owner, { title: "Aprovar arte do Natal" });
    const b = await task(owner, { title: "Imprimir materiais", assigned: ana });
    await asOwner((tx) => tx.query(`insert into task_dependencies (task_id, depends_on, org_id) values ($1, $2, $3)`, [b, a, org]));
    await expect(setStatus(owner, b, "em_andamento")).rejects.toThrow(/bloqueada por: Aprovar arte/);
    await expect(asOwner((tx) => tx.query(`insert into task_dependencies (task_id, depends_on, org_id) values ($1, $2, $3)`, [a, b, org]))).rejects.toThrow(/circular/);
    await setStatus(owner, a, "concluida");
    expect(await notifs(ana, "Tarefa liberada")).toBe(1);
    await setStatus(owner, b, "em_andamento");
  });

  it("tarefa com subtarefas abertas não conclui; subtarefa não tem subtarefa", async () => {
    const p = await task(owner, { title: "Montar vitrine de Natal" });
    const s1 = await task(owner, { title: "Comprar enfeites", parent: p });
    await expect(setStatus(owner, p, "concluida")).rejects.toThrow(/subtarefas/);
    const s2 = await task(owner, { title: "Neto" });
    await expect(asOwner((tx) => tx.query(`update tasks set parent_id = $1 where id = $2`, [s1, s2]))).rejects.toThrow(/um nível/);
    await setStatus(owner, s1, "concluida");
    await setStatus(owner, p, "concluida");
  });
});

describe("notificações reais", () => {
  it("atribuição, comentário e revisão notificam as pessoas certas (nunca o autor)", async () => {
    const t = await task(owner, { title: "Revisar planilha de metas", assigned: bia });
    expect(await notifs(bia, "Nova tarefa atribuída%")).toBeGreaterThanOrEqual(1);
    await asUser(db, bia, (tx) => tx.query(`insert into task_comments (org_id, task_id, body) values ($1, $2, 'Comecei')`, [org, t]));
    expect(await notifs(owner, "Novo comentário%")).toBe(1);
    expect(await notifs(bia, "Novo comentário%")).toBe(0);
    await setStatus(bia, t, "em_revisao");
    expect(await notifs(owner, "Tarefa aguardando sua revisão")).toBe(1);
  });

  it("lembrete vencido vira notificação só para o dono; evento com aviso cria lembrete aos participantes", async () => {
    await asUser(db, ana, (tx) => tx.query(`insert into reminders (org_id, title, remind_at) values ($1, 'Ligar para a Kyly', now() - interval '1 minute')`, [org]));
    const byBia = await asUser(db, bia, async (tx) => (await q1(tx, `select public.process_due_reminders() n`)).n);
    expect(byBia).toBe(0);
    const byAna = await asUser(db, ana, async (tx) => (await q1(tx, `select public.process_due_reminders() n`)).n);
    expect(byAna).toBe(1);
    expect(await notifs(ana, "Lembrete: Ligar para a Kyly")).toBe(1);
    await asOwner((tx) => tx.query(`insert into calendar_events (org_id, title, kind, starts_at, attendees, remind_minutes) values ($1, 'Reunião com representante Milon', 'reuniao_representante', now() + interval '2 days', $2::uuid[], 60)`, [org, [ana, bia]]));
    // lembretes são pessoais (RLS): conferimos como servidor e como uma participante
    const r = Number((await db.query<Row>(`select count(*)::int n from reminders r join calendar_events e on e.id = r.event_id where e.title like 'Reunião com representante%'`)).rows[0]!.n);
    expect(r).toBe(3);
    const mine = await asUser(db, bia, async (tx) => (await q1(tx, `select count(*)::int n from reminders where event_id is not null`)).n);
    expect(mine).toBe(1);
  });

  it("resumo diário só pelo agendador (service role)", async () => {
    await expect(asOwner((tx) => tx.query(`select public.daily_task_digest()`))).rejects.toThrow(/permission denied/);
    await task(owner, { title: "Pagar fornecedor", assigned: ana, due: new Date().toISOString().slice(0, 10) });
    const n = Number((await db.query<Row>(`select public.daily_task_digest() n`)).rows[0]!.n);
    expect(n).toBeGreaterThanOrEqual(1);
    const again = Number((await db.query<Row>(`select public.daily_task_digest() n`)).rows[0]!.n);
    expect(again).toBe(0);
  });
});

describe("agenda integrada, privacidade e feed", () => {
  it("agenda junta eventos recorrentes, tarefas e contas, respeitando permissões e eventos privados", async () => {
    await asOwner(async (tx) => {
      await tx.query(`insert into calendar_events (org_id, title, kind, starts_at, recurrence) values ($1, 'Reunião de equipe', 'reuniao_equipe', '2027-01-04 09:00-03', '{"freq":"weekly"}')`, [org]);
      await tx.query(`insert into calendar_events (org_id, title, starts_at, visibility) values ($1, 'Consulta particular', '2027-01-05 15:00-03', 'privado')`, [org]);
      await tx.query(`insert into tasks (org_id, title, due_date, assigned_to) values ($1, 'Enviar pedido Black Bambolê', '2027-01-06', $2)`, [org, ana]);
      await tx.query(`insert into financial_entries (org_id, kind, description, amount, due_date, competence_date) values ($1, 'pagar', 'Aluguel', 3500, '2027-01-10', '2027-01-01')`, [org]);
    });
    const own = await asOwner(async (tx) => (await q1(tx, `select public.get_agenda($1, '2027-01-01', '2027-01-31') a`, [org])).a);
    expect(own.filter((x: Row) => x.titulo === "Reunião de equipe").map((x: Row) => x.dia)).toEqual(["2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"]);
    expect(own.find((x: Row) => x.origem === "financeiro").titulo).toBe("Pagar: Aluguel");
    expect(own.some((x: Row) => x.titulo === "Consulta particular")).toBe(true);
    const ana_ = await asUser(db, ana, async (tx) => (await q1(tx, `select public.get_agenda($1, '2027-01-01', '2027-01-31') a`, [org])).a);
    expect(ana_.some((x: Row) => x.origem === "financeiro")).toBe(false);
    expect(ana_.some((x: Row) => x.titulo === "Consulta particular")).toBe(false);
    expect(ana_.some((x: Row) => x.titulo === "Enviar pedido Black Bambolê")).toBe(true);
  });

  it("anotação privada só o autor vê; compartilhada a equipe vê; caixa de entrada é pessoal", async () => {
    await asUser(db, bia, async (tx) => {
      await tx.query(`insert into notes (org_id, title, content) values ($1, 'Ideias pessoais', 'x')`, [org]);
      await tx.query(`insert into notes (org_id, title, content, shared) values ($1, 'Pauta da reunião', 'y', true)`, [org]);
      await tx.query(`insert into inbox_items (org_id, text) values ($1, 'Pedir orçamento de vitrine')`, [org]);
    });
    const seen = await asUser(db, ana, (tx) => qa(tx, `select title from notes order by title`));
    expect(seen.map((x) => x.title)).toEqual(["Pauta da reunião"]);
    const inbox = await asUser(db, ana, (tx) => qa(tx, `select id from inbox_items`));
    expect(inbox).toEqual([]);
  });

  it("feed ICS por token traz eventos da equipe e tarefas da pessoa; token inválido não traz nada", async () => {
    await asUser(db, ana, (tx) => tx.query(`insert into calendar_feed_tokens (user_id, org_id, token_hash) values ($1, $2, 'hash-ana')`, [ana, org]));
    const f = (await db.query<Row>(`select public.agenda_feed('hash-ana') f`)).rows[0]!.f;
    expect(f.itens.some((x: Row) => x.titulo === "Reunião de equipe")).toBe(true);
    expect(f.itens.some((x: Row) => x.titulo === "Consulta particular")).toBe(false);
    expect((await db.query<Row>(`select public.agenda_feed('nada') f`)).rows[0]!.f).toBeNull();
    await expect(asUser(db, ana, (tx) => tx.query(`select public.agenda_feed('hash-ana')`))).rejects.toThrow(/permission denied/);
  });

  it("status ampliados são aceitos e inválidos recusados", async () => {
    const t = await task(owner, { title: "Ideia de vitrine", status: "caixa_entrada" });
    for (const s of ["a_fazer", "aguardando", "em_revisao", "cancelada"]) await setStatus(owner, t, s);
    await expect(setStatus(owner, t, "pausada")).rejects.toThrow(/check/);
  });
});
