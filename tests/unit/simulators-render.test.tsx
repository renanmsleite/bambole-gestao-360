import { describe, it, expect } from "vitest";
import { renderToString } from "react-dom/server";
import { Simulators, SIM_TABS } from "@/modules/financeiro/ui/simulators";

const defaults = { cardFeePct: 3.5, anticipationPct: 1.99, fixedMonthly: 30000, mcPct: 40, avgTicket: 150, workingDays: 25 };

describe("simuladores renderizam com valores padrão", () => {
  for (const [key, label] of SIM_TABS) {
    it(`${label} calcula sem erro`, () => {
      const html = renderToString(<Simulators defaults={defaults} initialTab={key} />);
      expect(html).toContain(label === "Promoções" ? "Descontos promocionais" : label.split(" ")[0]);
      expect(html).not.toContain("Verifique os valores");
      expect(html).toMatch(/R\$/);
    });
  }
});
