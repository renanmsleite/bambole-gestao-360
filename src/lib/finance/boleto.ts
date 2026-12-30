/** Leitura da linha digitável ou do código de barras de boletos (padrão FEBRABAN). */
export interface BoletoInfo { kind: "bancario" | "convenio"; amount: number | null; dueDate: string | null }

const mod10 = (s: string) => {
  let sum = 0, w = 2;
  for (let i = s.length - 1; i >= 0; i--) { const n = Number(s[i]) * w; sum += n > 9 ? n - 9 : n; w = w === 2 ? 1 : 2; }
  return (10 - (sum % 10)) % 10;
};
const DAY = 86_400_000;
const BASE = Date.UTC(1997, 9, 7);

/** O fator de vencimento reiniciou em 1000 no dia 22/02/2025: entre as duas datas possíveis, vale a mais próxima de hoje. */
function dueFromFactor(factor: number, today: string): string | null {
  if (factor < 1000) return null;
  const now = Date.parse(`${today}T00:00:00Z`);
  const a = BASE + factor * DAY, b = a + 9000 * DAY;
  return new Date(Math.abs(a - now) <= Math.abs(b - now) ? a : b).toISOString().slice(0, 10);
}

/** Retorna null se não for um boleto válido (tamanho ou dígito verificador). */
export function parseBoleto(input: string, today: string): BoletoInfo | null {
  const d = input.replace(/\D/g, "");
  if (d.length === 47) {
    if (mod10(d.slice(0, 9)) !== Number(d[9]) || mod10(d.slice(10, 20)) !== Number(d[20]) || mod10(d.slice(21, 31)) !== Number(d[31])) return null;
    return { kind: "bancario", dueDate: dueFromFactor(Number(d.slice(33, 37)), today), amount: Number(d.slice(37)) / 100 || null };
  }
  if (d.length === 48 && d[0] === "8") return convenio([0, 12, 24, 36].map((i) => d.slice(i, i + 11)).join(""));
  if (d.length === 44) return d[0] === "8" ? convenio(d) : { kind: "bancario", dueDate: dueFromFactor(Number(d.slice(5, 9)), today), amount: Number(d.slice(9, 19)) / 100 || null };
  return null;
}
/** Contas de consumo e tributos: trazem o valor (quando o 3º dígito é 6 ou 8), mas não um vencimento padronizado. */
const convenio = (bar: string): BoletoInfo => ({ kind: "convenio", dueDate: null, amount: bar[2] === "6" || bar[2] === "8" ? Number(bar.slice(4, 15)) / 100 || null : null });
