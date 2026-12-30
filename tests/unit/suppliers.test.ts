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
    expect(a[2]!.tone).toBe(-1);
    for (const x of a) expect(b.find((y) => y.id === x.id)?.tone).toBe(x.tone);
  });
  it("a posição escolhida vem primeiro; sem posição, vai depois e antes de Outros", () => {
    const rows = [["Outros", null], ["Alfa", null], ["Beta", 2], ["Zeta", 1]].map(([name, menu_order]) => ({ id: String(name), name: String(name), active: true, menu_order: menu_order as number | null }));
    expect(supplierNavItems(rows).map((x) => x.name)).toEqual(["Zeta", "Beta", "Alfa", "Outros"]);
  });
});
