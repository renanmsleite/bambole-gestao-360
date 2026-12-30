import { describe, expect, it } from "vitest";
import { supplierInitials, supplierNavItems } from "@/lib/suppliers";

describe("fornecedores no menu", () => {
  it("iniciais do ícone", () => {
    expect(["Marca Azul", "Alfa&Beta", "Gama / Delta / Zeta", "Único", "  ", "X"].map(supplierInitials)).toEqual(["MA", "AB", "GD", "Ún", "?", "X"]);
  });
  it("ordem alfabética, Outros no fim, e a cor não muda quando entra outro fornecedor", () => {
    const rows = [{ id: "1", name: "Outros", active: true }, { id: "2", name: "Zeta", active: true }, { id: "3", name: "Alfa", active: false }];
    const a = supplierNavItems(rows), b = supplierNavItems([...rows, { id: "4", name: "Beta", active: true }]);
    expect(a.map((x) => x.name)).toEqual(["Alfa", "Zeta", "Outros"]);
    for (const x of a) expect(b.find((y) => y.id === x.id)?.tone).toBe(x.tone);
  });
});
