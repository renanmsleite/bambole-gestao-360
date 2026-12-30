import { describe, expect, it } from "vitest";
import { billAlertText, isPushEndpoint, type BillAlert } from "@/lib/finance/alerts";

const a = (o: Partial<BillAlert> = {}): BillAlert => ({ overdue_n: 0, overdue_sum: 0, today_n: 0, today_sum: 0, soon_n: 0, soon_sum: 0, next_day: null, bills: [], ...o });
const t = (o: Partial<BillAlert>) => { const r = billAlertText(a(o)); return { title: r.title.replace(/\s/g, " "), body: r.body.replace(/\s/g, " ") }; };
describe("aviso de boletos", () => {
  it("põe o mais urgente no título e lista o restante", () => {
    expect(t({ today_n: 2, today_sum: 300, overdue_n: 1, overdue_sum: 50, bills: [{ who: "Marca X", amount: 200 }, { who: "Aluguel", amount: 100 }] }))
      .toEqual({ title: "2 contas vencem hoje: R$ 300,00", body: "1 conta vencida: R$ 50,00. Marca X R$ 200,00, Aluguel R$ 100,00 e mais 1" });
    expect(t({ soon_n: 1, soon_sum: 10, next_day: "2026-12-31", bills: [{ who: "Luz", amount: 10 }] })).toEqual({ title: "1 conta vence em 31/12: R$ 10,00", body: "Luz R$ 10,00" });
  });
  it("só aceita serviços de notificação conhecidos", () => {
    for (const ok of ["https://fcm.googleapis.com/fcm/send/x", "https://web.push.apple.com/x", "https://updates.push.services.mozilla.com/x"]) expect(isPushEndpoint(ok)).toBe(true);
    for (const no of ["http://fcm.googleapis.com/x", "https://localhost/x", "https://fcm.googleapis.com.evil.test/x", "https://x@fcm.googleapis.com/", "https://evilpush.apple.com.br/", "nada"]) expect(isPushEndpoint(no)).toBe(false);
  });
});
