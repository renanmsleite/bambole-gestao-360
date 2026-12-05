// Importação do histórico de permutas (v0.20.0)
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb, createUser, asUser } from "./setup";
import { validateBarterRows } from "@/lib/marketing/barter-import";

type Row = Record<string, any>;
let db: PGlite;
let owner: string;
const ids: Record<string, string> = {};
const as = <T>(fn: (q: (sql: string, p?: unknown[]) => Promise<Row[]>) => Promise<T>) =>
  asUser(db, owner, (tx) => fn(async (sql, p = []) => (await tx.query<Row>(sql, p)).rows));

const sheet: Record<string, string>[] = [
  { influencer: "Jéssica Tomé", tipo: "divulgacao", data: "05/11/2026", descricao: "3 stories do conjunto novo", formato: "Stories" },   // vem antes do pacote na planilha
  { influencer: "Jéssica Tomé", tipo: "pacote", data: "01/11/2026", fim: "30/11/2026", valor: "300,00", descricao: "4 stories/semana" },
  { influencer: "jéssica tomé", tipo: "Retirada", data: "08/11/2026", valor: "180,00", descricao: "2 conjuntos" },
  { influencer: "Jéssica Tomé", tipo: "credito", data: "20/11/2026", valor: "50,00", descricao: "Bônus reels" },
  { influencer: "Nova Influencer", tipo: "divulgacao", data: "10/11/2026", descricao: "1 reels" },   // sem pacote: erro
  { influencer: "Jéssica Tomé", tipo: "festa", data: "10/11/2026", descricao: "x" },                 // tipo inválido
];

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "dona@x.test", "Dona");
  await as(async (q) => {
    ids.org = (await q(`select public.create_organization('Loja') id`))[0]!.id;
    await q(`insert into influencers (org_id, name) values ($1, 'Jéssica Tomé')`, [ids.org]);
  });
}, 300_000);

describe("importação do histórico de permutas", () => {
  it("valida a planilha (tipo, datas, valores, descrição)", () => {
    const v = validateBarterRows(sheet);
    expect(v.map((r) => r.status)).toEqual(["ok", "ok", "ok", "ok", "ok", "erro"]);
    expect(v[2]!.data!.tipo).toBe("retirada");
  });
  it("grava pacotes primeiro, liga divulgação e retirada ao pacote, cria influencer nova e aponta o que ficou sem pacote", async () => {
    const ok = validateBarterRows(sheet).filter((r) => r.status === "ok").map((r) => ({ ...r.data!, linha: r.line }));
    const r = (await as((q) => q(`select public.import_influencer_barter($1, $2::jsonb) r`, [ids.org, JSON.stringify(ok)])))[0]!.r;
    expect([r.influencers_novas, r.pacotes, r.divulgacoes, r.movimentos, r.ignoradas]).toEqual([1, 1, 1, 2, 0]);
    expect(r.erros).toHaveLength(1);
    expect(r.erros[0].linha).toBe(6);
    const pkg = (await as((q) => q(`select id, barter_value from influencer_partnerships where org_id = $1`, [ids.org])))[0]!;
    const linked = await as((q) => q(`select (select count(*) from influencer_deliverables where partnership_id = $1 and status = 'entregue' and delivered_at = '2026-11-05') d,
      (select coalesce(sum(case when kind = 'retirada' then amount else -amount end), 0) from influencer_barter_moves where partnership_id = $1) used`, [pkg.id]));
    expect([Number(linked[0]!.d), Number(pkg.barter_value) - Number(linked[0]!.used)]).toEqual([1, 170]);
  });
  it("reimportar a mesma planilha não duplica", async () => {
    const ok = validateBarterRows(sheet).filter((r) => r.status === "ok").map((r) => ({ ...r.data!, linha: r.line }));
    const r = (await as((q) => q(`select public.import_influencer_barter($1, $2::jsonb) r`, [ids.org, JSON.stringify(ok)])))[0]!.r;
    expect([r.pacotes, r.divulgacoes, r.movimentos, r.ignoradas, r.influencers_novas]).toEqual([0, 0, 0, 4, 0]);
  });
});
