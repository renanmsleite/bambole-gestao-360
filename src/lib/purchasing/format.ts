import { formatBRL, toNumber } from "@/lib/format";
type Num = number | string | null | undefined;
const has = (v: Num) => v !== null && v !== undefined;
export const brlOrNull = (v: Num) => (has(v) ? formatBRL(v) : null);
export const pctOrNull = (v: Num, d = 1) => (has(v) ? `${toNumber(v).toFixed(d).replace(".", ",")}%` : null);
export const daysOrNull = (v: Num) => (has(v) ? `${Math.round(toNumber(v))} dias` : null);
export const turnOrNull = (v: Num) => (has(v) ? `${toNumber(v).toFixed(1).replace(".", ",")}x ao ano` : null);
