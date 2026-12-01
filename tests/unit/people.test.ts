import { describe, it, expect } from "vitest";
import {
  addMonthsISO, commission, cpfValid, maskCpf, minutesLabel, mondayOf, monthEnd, nextEntryKinds, parseQuestions, questionsToText, shiftMinutes,
  SUGGESTED_CHECKLISTS, SUGGESTED_TRACK_ORDER, TRACK_CATEGORY, CHECKLIST_CATEGORY, videoEmbed, workedMinutes,
} from "@/lib/people";

describe("jornada (mesma regra do banco)", () => {
  it("soma só os pares início→fim e ignora registro solto", () => {
    const at = (h: string) => `2026-11-24T${h}:00-03:00`;
    expect(workedMinutes([{ kind: "entrada", at: at("09:02") }, { kind: "inicio_intervalo", at: at("12:00") }, { kind: "fim_intervalo", at: at("13:00") }, { kind: "saida", at: at("18:10") }])).toBe(488);
    expect(workedMinutes([{ kind: "entrada", at: at("09:00") }])).toBe(0);
  });
  it("sequência de registros e rótulos", () => {
    expect(nextEntryKinds(null)).toEqual(["entrada"]);
    expect(nextEntryKinds("entrada")).toEqual(["inicio_intervalo", "saida"]);
    expect(nextEntryKinds("inicio_intervalo")).toEqual(["fim_intervalo"]);
    expect(minutesLabel(488)).toBe("8h08");
    expect(minutesLabel(-15, true)).toBe("−0h15");
    expect(minutesLabel(30, true)).toBe("+0h30");
    expect(shiftMinutes("09:00", "18:00", 60)).toBe(480);
  });
});

describe("comissão (espelha compute_commissions)", () => {
  it("base líquida de devoluções e bônus só ao bater a meta", () => {
    expect(commission(1600, 100, 3, 1400, 1)).toEqual({ base: 1500, met: true, value: 45, bonus: 15, total: 60 });
    expect(commission(1000, 0, 3, 1400, 1)).toMatchObject({ met: false, bonus: 0, total: 30 });
    expect(commission(100, 300, 3, null, 1)).toMatchObject({ base: 0, total: 0 });
  });
});

describe("datas", () => {
  it("segunda-feira, fim de mês e soma de meses", () => {
    expect(mondayOf("2026-12-06")).toBe("2026-11-30");
    expect(mondayOf("2026-11-30")).toBe("2026-11-30");
    expect(monthEnd("2027-02-10")).toBe("2027-02-28");
    expect(addMonthsISO("2026-12-15", 1)).toBe("2027-01-01");
  });
});

describe("LGPD", () => {
  it("valida CPF pelos dígitos verificadores e mascara na exibição", () => {
    expect(cpfValid("529.982.247-25")).toBe(true);
    expect(cpfValid("52998224724")).toBe(false);
    expect(cpfValid("11111111111")).toBe(false);
    expect(maskCpf("52998224725")).toBe("***.982.***-**");
    expect(maskCpf(null)).toBe("—");
  });
});

describe("Universidade", () => {
  it("as 11 trilhas pedidas existem", () => {
    expect(SUGGESTED_TRACK_ORDER).toHaveLength(11);
    for (const k of SUGGESTED_TRACK_ORDER) expect(TRACK_CATEGORY[k]?.hint.length).toBeGreaterThan(10);
  });
  it("incorpora só YouTube/Vimeo em https", () => {
    expect(videoEmbed("https://www.youtube.com/watch?v=abc123")).toBe("https://www.youtube-nocookie.com/embed/abc123");
    expect(videoEmbed("https://youtu.be/xyz")).toBe("https://www.youtube-nocookie.com/embed/xyz");
    expect(videoEmbed("https://vimeo.com/76979871")).toBe("https://player.vimeo.com/video/76979871");
    expect(videoEmbed("http://youtube.com/watch?v=a")).toBeNull();
    expect(videoEmbed("https://exemplo.com/video.mp4")).toBeNull();
  });
  it("lê e escreve questões no formato de texto, exigindo uma correta", () => {
    const txt = "Em quanto tempo cumprimentar?\n* Em até 10 segundos\n- Depois\n\nPerguntar a idade?\n- Não\n* Sim";
    const r = parseQuestions(txt);
    expect(r.errors).toEqual([]);
    expect(r.questions).toEqual([{ q: "Em quanto tempo cumprimentar?", options: ["Em até 10 segundos", "Depois"], correct: 0 }, { q: "Perguntar a idade?", options: ["Não", "Sim"], correct: 1 }]);
    expect(parseQuestions(questionsToText(r.questions)).questions).toEqual(r.questions);
    expect(parseQuestions("Sem correta?\n- a\n- b").errors[0]).toMatch(/exatamente uma/);
    expect(parseQuestions("Duas?\n* a\n* b").errors[0]).toMatch(/exatamente uma/);
    expect(parseQuestions("Uma só?\n* a").errors[0]).toMatch(/2 alternativas/);
  });
});

describe("checklists sugeridos", () => {
  it("cobrem as 8 rotinas pedidas, cada uma com itens obrigatórios", () => {
    expect(SUGGESTED_CHECKLISTS.map((c) => c.category).sort()).toEqual(Object.keys(CHECKLIST_CATEGORY).filter((k) => k !== "outro").sort());
    for (const c of SUGGESTED_CHECKLISTS) {
      expect(c.items.some(([, req]) => req)).toBe(true);
      if (c.schedule === "agendado") expect(c.weekdays.length).toBeGreaterThan(0);
    }
  });
});
