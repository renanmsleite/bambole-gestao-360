import { describe, it, expect, beforeAll } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { createTestDb, createUser, asUser } from "./setup";

let db: PGlite;
let owner: string, admin: string, ana: string, bia: string;
let org: string, maria: string, joana: string;
type Row = Record<string, any>;
const q1 = async (tx: Transaction, sql: string, p: unknown[] = []) => (await tx.query<Row>(sql, p)).rows[0]!;
const qa = async (tx: Transaction, sql: string, p: unknown[] = []) => (await tx.query<Row>(sql, p)).rows;
const asOwner = <T>(fn: (tx: Transaction) => Promise<T>) => asUser(db, owner, fn);
const newConv = (user: string, body: Row) => asUser(db, user, async (tx) => (await q1(tx,
  `insert into wa_conversations (org_id, phone_digits, contact_name, assigned_user_id) values ($1, $2, $3, $4) returning id`, [org, body.phone, body.name ?? null, body.assigned ?? null])).id as string);
const msg = (user: string, conv: string, direction: "in" | "out", body: string, at?: string) => asUser(db, user, (tx) =>
  tx.query(`insert into wa_messages (org_id, conversation_id, direction, body, sent_at) values ($1, $2, $3, $4, coalesce($5::timestamptz, now()))`, [org, conv, direction, body, at ?? null]));
const webhook = (p: Row) => db.query(`select public.wa_ingest_webhook($1, $2::jsonb) r`, [org, JSON.stringify(p)]).then((r) => (r.rows[0] as Row).r);
const inbound = (id: string, from: string, text: string, name = "Maria") => ({ entry: [{ changes: [{ field: "messages", value: {
  contacts: [{ wa_id: from, profile: { name } }], messages: [{ id, from, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: text } }] } }] }] });

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dona@wa.test", "Dona");
  admin = await createUser(db, "adm@wa.test", "Admin");
  ana = await createUser(db, "ana@wa.test", "Ana");
  bia = await createUser(db, "bia@wa.test", "Bia");
  org = await asOwner(async (tx) => (await q1(tx, `select public.create_organization('Bambolê WA') id`)).id);
  await asOwner(async (tx) => {
    await tx.query(`select public.add_member($1, $2, 'administrador')`, [org, admin]);
    await tx.query(`select public.add_member($1, $2, 'vendedor')`, [org, ana]);
    await tx.query(`select public.add_member($1, $2, 'vendedor')`, [org, bia]);
    await tx.query(`insert into sellers (org_id, name, user_id) values ($1, 'Ana', $2), ($1, 'Bia', $3)`, [org, ana, bia]);
    maria = (await q1(tx, `insert into customers (org_id, name, phone) values ($1, 'Maria Souza', '(16) 99999-0001') returning id`, [org])).id;
    joana = (await q1(tx, `insert into customers (org_id, name, phone) values ($1, 'Joana Lima', '(16) 98888-0002') returning id`, [org])).id;
  });
});

describe("atendimento manual e funil", () => {
  let conv: string;
  it("vincula o cliente pelo telefone e mede o tempo da primeira resposta", async () => {
    conv = await newConv(ana, { phone: "5516999990001", assigned: ana });
    const c = await asOwner((tx) => q1(tx, `select customer_id, contact_name, stage from wa_conversations where id = $1`, [conv]));
    expect(c).toEqual({ customer_id: maria, contact_name: "Maria Souza", stage: "novo_contato" });
    await msg(ana, conv, "in", "Oi, tem body tamanho 2?", new Date(Date.now() - 10 * 60000).toISOString());
    await msg(ana, conv, "out", "Tenho sim! Kyly e Milon.");
    const r = await asOwner((tx) => q1(tx, `select stage, unread, round(extract(epoch from first_response_at - first_inbound_at) / 60) mins from wa_conversations where id = $1`, [conv]));
    expect(r).toEqual({ stage: "em_atendimento", unread: 0, mins: "10" });
  });

  it("vendedora só vê os próprios atendimentos e os não atribuídos; administrador vê todos", async () => {
    const seenByBia = await asUser(db, bia, (tx) => qa(tx, `select id from wa_conversations where id = $1`, [conv]));
    expect(seenByBia).toEqual([]);
    const msgsByBia = await asUser(db, bia, (tx) => qa(tx, `select id from wa_messages where conversation_id = $1`, [conv]));
    expect(msgsByBia).toEqual([]);
    const seenByAdmin = await asUser(db, admin, (tx) => qa(tx, `select id from wa_conversations where id = $1`, [conv]));
    expect(seenByAdmin.length).toBe(1);
  });

  it("venda perdida exige motivo e o histórico de etapas é registrado", async () => {
    await expect(asUser(db, ana, (tx) => tx.query(`update wa_conversations set stage = 'venda_perdida' where id = $1`, [conv]))).rejects.toThrow(/check/);
    await asUser(db, ana, (tx) => tx.query(`update wa_conversations set stage = 'negociacao', estimated_value = 250 where id = $1`, [conv]));
    await asUser(db, ana, (tx) => tx.query(`update wa_conversations set stage = 'venda_perdida', lost_reason = 'sem_tamanho' where id = $1`, [conv]));
    const h = await asOwner((tx) => qa(tx, `select to_stage from wa_stage_history where conversation_id = $1 order by changed_at, to_stage`, [conv]));
    expect(h.map((x) => x.to_stage)).toEqual(expect.arrayContaining(["novo_contato", "em_atendimento", "negociacao", "venda_perdida"]));
  });

  it("distribuição por menor carga atribui à vendedora com menos atendimentos abertos", async () => {
    await asOwner((tx) => tx.query(`update organizations set wa_assignment_mode = 'menor_carga' where id = $1`, [org]));
    const c2 = await newConv(owner, { phone: "5516977770003", name: "Cliente nova" });
    const a = await asOwner((tx) => q1(tx, `select assigned_user_id from wa_conversations where id = $1`, [c2]));
    expect(a.assigned_user_id).toBe(bia);
    await asOwner((tx) => tx.query(`update organizations set wa_assignment_mode = 'manual' where id = $1`, [org]));
  });

  it("só um atendimento aberto por telefone", async () => {
    await expect(newConv(owner, { phone: "5516977770003" })).rejects.toThrow(/duplicate|unique/);
  });
});

describe("regras de envio pela API oficial", () => {
  let conv: string, mkt: string, util: string;
  beforeAll(async () => {
    conv = await newConv(owner, { phone: "5516988880002", assigned: owner });
    await asOwner(async (tx) => {
      mkt = (await q1(tx, `insert into wa_templates (org_id, name, category, body, example_values) values ($1, 'novidades_marca', 'marketing', 'Oi {{1}}, chegou {{2}}!', '{Maria,Kyly}') returning id`, [org])).id;
      util = (await q1(tx, `insert into wa_templates (org_id, name, category, body) values ($1, 'pedido_pronto', 'utility', 'Seu pedido está pronto para retirada.') returning id`, [org])).id;
    });
  });

  it("sem mensagem do cliente nas últimas 24h, só template aprovado", async () => {
    const r = await asOwner(async (tx) => (await q1(tx, `select public.wa_can_send($1) r`, [conv])).r);
    expect(r).toMatchObject({ ok: false, needs_template: true });
    const t = await asOwner(async (tx) => (await q1(tx, `select public.wa_can_send($1, $2) r`, [conv, util])).r);
    expect(t).toMatchObject({ ok: false, reason: expect.stringMatching(/não aprovado/) });
    await expect(asOwner((tx) => tx.query(`select public.wa_record_outbound($1, 'oi', null, 'wamid.x', 'enviada')`, [conv]))).rejects.toThrow(/24 horas/);
  });

  it("aprovar template: vendedora não pode; exige id da Meta; aprovado não é editado", async () => {
    await asUser(db, ana, (tx) => tx.query(`update wa_templates set status = 'aprovado', meta_template_id = '1' where id = $1`, [util]));
    expect((await asOwner((tx) => q1(tx, `select status from wa_templates where id = $1`, [util]))).status).toBe("rascunho");
    await expect(asUser(db, admin, (tx) => tx.query(`update wa_templates set status = 'aprovado' where id = $1`, [util]))).rejects.toThrow(/ID do template/);
    await asUser(db, admin, (tx) => tx.query(`update wa_templates set status = 'aprovado', meta_template_id = '123' where id in ($1, $2)`, [util, mkt]));
    await expect(asUser(db, admin, (tx) => tx.query(`update wa_templates set body = 'outro' where id = $1`, [util]))).rejects.toThrow(/não pode ser editado/);
  });

  it("template utilitário aprovado pode ir fora da janela; de marketing exige consentimento", async () => {
    const u = await asOwner(async (tx) => (await q1(tx, `select public.wa_can_send($1, $2) r`, [conv, util])).r);
    expect(u.ok).toBe(true);
    const m1 = await asOwner(async (tx) => (await q1(tx, `select public.wa_can_send($1, $2) r`, [conv, mkt])).r);
    expect(m1).toMatchObject({ ok: false, reason: expect.stringMatching(/consentimento/) });
    await asOwner((tx) => tx.query(`insert into customer_consents (org_id, customer_id, channel, granted, source) values ($1, $2, 'whatsapp', true, 'loja')`, [org, joana]));
    const m2 = await asOwner(async (tx) => (await q1(tx, `select public.wa_can_send($1, $2) r`, [conv, mkt])).r);
    expect(m2.ok).toBe(true);
  });

  it("dentro da janela, texto livre é permitido e o envio é registrado como API", async () => {
    await msg(owner, conv, "in", "Oi!");
    const r = await asOwner(async (tx) => (await q1(tx, `select public.wa_can_send($1) r`, [conv])).r);
    expect(r.ok).toBe(true);
    await asOwner((tx) => tx.query(`select public.wa_record_outbound($1, 'Olá!', null, 'wamid.ok1', 'enviada')`, [conv]));
    const m = await asOwner((tx) => q1(tx, `select source, status from wa_messages where wa_message_id = 'wamid.ok1'`));
    expect(m).toEqual({ source: "api", status: "enviada" });
  });

  it("usuário não insere mensagem como se tivesse vindo da API", async () => {
    await expect(asOwner((tx) => tx.query(`insert into wa_messages (org_id, conversation_id, direction, source, body, status) values ($1, $2, 'out', 'api', 'x', 'enviada')`, [org, conv]))).rejects.toThrow(/row-level security/);
  });
});

describe("webhook oficial", () => {
  it("cria atendimento, ignora mensagem repetida e atualiza status de entrega", async () => {
    await webhook(inbound("wamid.in1", "5516966660009", "Quero ver vestidos", "Carla"));
    await webhook(inbound("wamid.in1", "5516966660009", "Quero ver vestidos", "Carla"));
    const c = await asOwner((tx) => qa(tx, `select c.origin, c.contact_name, (select count(*)::int from wa_messages m where m.conversation_id = c.id) n from wa_conversations c where phone_digits = '5516966660009'`));
    expect(c).toEqual([{ origin: "api", contact_name: "Carla", n: 1 }]);
    await webhook({ entry: [{ changes: [{ field: "messages", value: { statuses: [{ id: "wamid.ok1", status: "read" }] } }] }] });
    await webhook({ entry: [{ changes: [{ field: "messages", value: { statuses: [{ id: "wamid.ok1", status: "delivered" }] } }] }] });
    const m = await asOwner((tx) => q1(tx, `select status from wa_messages where wa_message_id = 'wamid.ok1'`));
    expect(m.status).toBe("lida");
  });

  it("\"SAIR\" registra recusa de ofertas do cliente", async () => {
    await webhook(inbound("wamid.in2", "5516988880002", "SAIR", "Joana"));
    const r = await asOwner(async (tx) => (await q1(tx, `select marketing_consent from customers where id = $1`, [joana])).marketing_consent);
    expect(r).toBe(false);
  });

  it("usuário autenticado não chama a ingestão (só o servidor com service role)", async () => {
    await expect(asOwner((tx) => tx.query(`select public.wa_ingest_webhook($1, '{}'::jsonb)`, [org]))).rejects.toThrow(/permission denied/);
  });
});

describe("campanhas de reativação", () => {
  let camp: string;
  it("público só com consentimento; aprovação exige permissão; envio manual só depois de aprovada", async () => {
    await asOwner((tx) => tx.query(`insert into customer_consents (org_id, customer_id, channel, granted, source) values ($1, $2, 'whatsapp', true, 'loja')`, [org, maria]));
    camp = await asOwner(async (tx) => (await q1(tx, `insert into wa_campaigns (org_id, name, kind, message_text) values ($1, 'Volta às compras', 'reativacao', 'Oi! Chegou novidade no seu tamanho.') returning id`, [org])).id);
    const r = await asOwner(async (tx) => (await q1(tx, `select public.wa_set_recipients($1, $2::uuid[]) r`, [camp, [maria, joana]])).r);
    expect(r).toEqual({ incluidos: 1, excluidos: 1 });
    await expect(asOwner((tx) => tx.query(`select public.wa_mark_recipient($1, $2, 'enviado_manual')`, [camp, maria]))).rejects.toThrow(/não aprovada/);
    await asUser(db, ana, (tx) => tx.query(`update wa_campaigns set status = 'aprovada' where id = $1`, [camp]));
    expect((await asOwner((tx) => q1(tx, `select status from wa_campaigns where id = $1`, [camp]))).status).toBe("rascunho");
    await asOwner((tx) => tx.query(`update wa_campaigns set status = 'aprovada' where id = $1`, [camp]));
    await asUser(db, ana, (tx) => tx.query(`select public.wa_mark_recipient($1, $2, 'enviado_manual')`, [camp, maria]));
    const x = await asOwner((tx) => q1(tx, `select (select status from wa_campaigns where id = $1) c, (select status from wa_campaign_recipients where campaign_id = $1) r,
      (select count(*)::int from customer_interactions where customer_id = $2 and summary like 'Campanha%') i`, [camp, maria]));
    expect(x).toEqual({ c: "em_execucao", r: "enviado_manual", i: 1 });
    await expect(asOwner((tx) => tx.query(`update wa_campaigns set message_text = 'outro' where id = $1`, [camp]))).rejects.toThrow(/não pode/);
  });
});

describe("painel, recuperação e LGPD", () => {
  it("painel conta atendimentos, conversão, motivos de perda, pendentes e tempo de resposta", async () => {
    const d = await asOwner(async (tx) => (await q1(tx, `select public.get_wa_dashboard($1, current_date - 1, current_date) d`, [org])).d);
    expect(d.atendimentos).toBeGreaterThanOrEqual(4);
    expect(d.perdidas).toBe(1);
    expect(d.conversao_pct).toBe(0);
    expect(d.motivos_perda).toEqual([{ motivo: "sem_tamanho", n: 1 }]);
    expect(Number(d.tempo_medio_resposta_min)).toBeGreaterThanOrEqual(0);
    expect(d.pendentes).toBeGreaterThanOrEqual(1);
    expect(d.por_vendedor.find((v: Row) => v.nome === "Ana").perdidas).toBe(1);
  });

  it("recuperação lista negociações paradas", async () => {
    const c = await newConv(owner, { phone: "5516955550000", assigned: owner });
    await asOwner((tx) => tx.query(`update wa_conversations set stage = 'produtos_apresentados', estimated_value = 180, last_message_at = now() - interval '5 days' where id = $1`, [c]));
    const r = await asOwner(async (tx) => (await q1(tx, `select public.get_wa_recovery($1) r`, [org])).r);
    expect(r.map((x: Row) => x.id)).toContain(c);
    expect(r.find((x: Row) => x.id === c).parado_dias).toBeGreaterThanOrEqual(5);
  });

  it("anonimizar o cliente apaga o conteúdo das conversas dele", async () => {
    await asOwner((tx) => tx.query(`select public.anonymize_customer($1)`, [maria]));
    const r = await asOwner((tx) => qa(tx, `select distinct m.body from wa_messages m join wa_conversations c on c.id = m.conversation_id where c.customer_id = $1`, [maria]));
    expect(r).toEqual([{ body: "[anonimizado]" }]);
    const c = await asOwner((tx) => q1(tx, `select phone_digits, contact_name from wa_conversations where customer_id = $1 limit 1`, [maria]));
    expect(c).toEqual({ phone_digits: null, contact_name: null });
  });
});
