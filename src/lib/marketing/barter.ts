/** Saldo da permuta de uma influencer: permutas dos pacotes válidos + créditos extras − retiradas. */
export function barterBalance(i: { packages: { barter_value: number; status: string }[]; moves: { kind: "retirada" | "credito"; amount: number }[] }) {
  const counts = (p: { status: string }) => p.status !== "negociacao" && p.status !== "cancelada";
  const credit = i.packages.filter(counts).reduce((a, p) => a + p.barter_value, 0) + i.moves.filter((m) => m.kind === "credito").reduce((a, m) => a + m.amount, 0);
  const used = i.moves.filter((m) => m.kind === "retirada").reduce((a, m) => a + m.amount, 0);
  return { credit, used, balance: Math.round((credit - used) * 100) / 100 };
}
