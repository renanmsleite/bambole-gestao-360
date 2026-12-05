import { describe, expect, it } from "vitest";
import { barterBalance } from "@/lib/marketing/barter";

const pkg = (v: number, status = "fechada") => ({ barter_value: v, status }) as never;
const mv = (kind: "retirada" | "credito", amount: number) => ({ kind, amount }) as never;

describe("saldo da permuta", () => {
  it("pacotes + créditos − retiradas; pacotes em negociação ou cancelados não contam", () => {
    expect(barterBalance({ packages: [pkg(300), pkg(300), pkg(500, "negociacao"), pkg(500, "cancelada")], moves: [mv("retirada", 250), mv("retirada", 400), mv("credito", 50)] }))
      .toEqual({ credit: 650, used: 650, balance: 0 });
  });
  it("negativo quando retirou mais do que a permuta", () => {
    expect(barterBalance({ packages: [pkg(300)], moves: [mv("retirada", 380)] }).balance).toBe(-80);
  });
});
