import { describe, it, expect } from "vitest";
import { buildIcs, describeRecurrence, nextOccurrence, PROJECT_TEMPLATES, ruleSuggestion } from "@/lib/productivity";

describe("recorrência (mesma regra do banco)", () => {
  it("diária, semanal por dias, mensal no fim do mês, anual e fim da série", () => {
    expect(nextOccurrence({ freq: "daily", interval: 2 }, "2026-12-01")).toBe("2026-12-03");
    expect(nextOccurrence({ freq: "weekly", weekdays: [1, 4] }, "2026-12-01")).toBe("2026-12-03");
    expect(nextOccurrence({ freq: "weekly", weekdays: [1, 4] }, "2026-12-03")).toBe("2026-12-07");
    expect(nextOccurrence({ freq: "weekly", interval: 2 }, "2026-12-01")).toBe("2026-12-15");
    expect(nextOccurrence({ freq: "monthly", monthday: 31 }, "2027-01-31")).toBe("2027-02-28");
    expect(nextOccurrence({ freq: "yearly" }, "2026-12-25")).toBe("2027-12-25");
    expect(nextOccurrence({ freq: "daily", until: "2026-12-01" }, "2026-12-01")).toBeNull();
  });
  it("descreve a regra em português", () => {
    expect(describeRecurrence({ freq: "weekly", weekdays: [1, 5] })).toBe("Toda semana (seg, sex)");
    expect(describeRecurrence({ freq: "monthly", monthday: 10, until: "2027-06-30" })).toBe("Todo mês no dia 10, até 30/06/2027");
    expect(describeRecurrence(null)).toBe("Não se repete");
  });
});

describe("caixa de entrada: sugestão por regras (sem IA)", () => {
  const today = "2026-11-30";
  it("classifica tipo, departamento, prioridade e prazo", () => {
    expect(ruleSuggestion("Pagar boleto da Kyly amanhã", today)).toMatchObject({ tipo: "tarefa", departamento: "financeiro", prazo: "2026-12-01", origem: "regras" });
    expect(ruleSuggestion("lembrar de ligar para a representante da Milon", today)).toMatchObject({ tipo: "lembrete", titulo: "Ligar para a representante da Milon", departamento: "compras" });
    expect(ruleSuggestion("Ideia: vitrine de Natal com balões", today)).toMatchObject({ tipo: "anotacao", departamento: "marketing" });
    expect(ruleSuggestion("URGENTE refazer post da campanha hoje", today)).toMatchObject({ prioridade: "urgente", prazo: today, departamento: "marketing" });
    expect(ruleSuggestion("Reunião com contador 15/12 às 14h", today)).toMatchObject({ tipo: "evento", prazo: "2026-12-15" });
    expect(ruleSuggestion("Revisar escala de 05/01", today).prazo).toBe("2027-01-05");
  });
});

describe("modelos de projeto", () => {
  it("todos os modelos pedidos existem, com prazos crescentes e dependências válidas (sem ciclo)", () => {
    for (const k of ["natal", "black", "colecao", "financeiro", "reforma", "expansao", "ecommerce", "treinamento"]) {
      const t = PROJECT_TEMPLATES[k]!;
      expect(t.tasks.length).toBeGreaterThanOrEqual(5);
      t.tasks.forEach((x, i) => (x.after ?? []).forEach((a) => { expect(a).toBeLessThan(i); expect(t.tasks[a]!.o).toBeLessThanOrEqual(x.o); }));
      expect(Math.max(...t.tasks.map((x) => x.o))).toBeLessThanOrEqual(t.days);
    }
  });
});

describe("feed ICS", () => {
  it("gera VCALENDAR válido com evento de dia inteiro, evento com horário, recorrência e texto escapado", () => {
    const ics = buildIcs([
      { uid: "ev-1", titulo: "Reunião de equipe; pauta, metas", inicio: "2027-01-04T12:00:00Z", fim: null, dia_inteiro: false, local: "Loja", descricao: "Linha 1\nLinha 2", recorrencia: { freq: "weekly", weekdays: [1] }, atualizado: "2026-11-30T10:00:00Z" },
      { uid: "task-2", titulo: "Tarefa: Pagar aluguel", inicio: "2027-01-10T12:00:00Z", fim: null, dia_inteiro: true, local: null, descricao: null, recorrencia: null, atualizado: "2026-11-30T10:00:00Z" },
    ], "America/Sao_Paulo", "Bambolê");
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0")).toBe(true);
    expect(ics).toContain("SUMMARY:Reunião de equipe\\; pauta\\, metas");
    expect(ics).toContain("DTSTART:20270104T120000Z");
    expect(ics).toContain("DTEND:20270104T130000Z");
    expect(ics).toContain("RRULE:FREQ=WEEKLY;BYDAY=MO");
    expect(ics).toContain("DESCRIPTION:Linha 1\\nLinha 2");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270110");
    expect(ics).toContain("DTEND;VALUE=DATE:20270111");
    expect(ics.trimEnd().endsWith("END:VCALENDAR")).toBe(true);
    expect(ics.split("\r\n").every((l) => l.length <= 75)).toBe(true);
  });
});
