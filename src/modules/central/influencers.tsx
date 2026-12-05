import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { barterBalance } from "@/lib/marketing/barter";
import { formatBRL, formatDate } from "@/lib/format";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** Resumo das influencers na Central de Comando: pacote do mês, divulgações, retiradas e saldo. */
export async function InfluencersSummary({ orgId, today }: { orgId: string; today: string }) {
  const supabase = await createClient();
  const [inf, par, del, mov] = await Promise.all([
    supabase.from("influencers").select("id, name").eq("org_id", orgId).eq("active", true).order("name"),
    supabase.from("influencer_partnerships").select("id, influencer_id, status, start_date, end_date, barter_value").eq("org_id", orgId).neq("status", "cancelada"),
    supabase.from("influencer_deliverables").select("partnership_id, delivered_at").eq("org_id", orgId).eq("status", "entregue"),
    supabase.from("influencer_barter_moves").select("influencer_id, partnership_id, kind, amount").eq("org_id", orgId),
  ]);
  const rows = (inf.data ?? []).map((i) => {
    const packages = (par.data ?? []).filter((p) => p.influencer_id === i.id).map((p) => ({ ...p, barter_value: Number(p.barter_value) }))
      .sort((a, b) => (b.start_date ?? "").localeCompare(a.start_date ?? ""));
    const moves = (mov.data ?? []).filter((m) => m.influencer_id === i.id).map((m) => ({ ...m, kind: m.kind as "retirada" | "credito", amount: Number(m.amount) }));
    const cur = packages.find((p) => (!p.start_date || p.start_date <= today) && (!p.end_date || p.end_date >= today)) ?? null;
    const ids = new Set(packages.map((p) => p.id));
    const posts = (del.data ?? []).filter((d) => ids.has(d.partnership_id) && d.delivered_at).map((d) => d.delivered_at as string).sort();
    const postsMonth = cur ? (del.data ?? []).filter((d) => d.partnership_id === cur.id && d.delivered_at).length : 0;
    const usedMonth = cur ? moves.filter((m) => m.partnership_id === cur.id).reduce((a, m) => a + (m.kind === "retirada" ? m.amount : -m.amount), 0) : 0;
    return { ...i, cur, postsMonth, usedMonth, last: posts[posts.length - 1] ?? null, balance: barterBalance({ packages, moves }).balance };
  });
  const owing = rows.filter((r) => r.balance < 0);
  const noPackage = rows.filter((r) => !r.cur).length;
  return (
    <Card>
      <CardHeader>
        <div><CardTitle>Influencers</CardTitle>
          <CardDescription>{rows.length} ativa(s){owing.length ? ` · ${owing.length} devendo à loja (${formatBRL(owing.reduce((a, r) => a + r.balance, 0))})` : ""}{noPackage ? ` · ${noPackage} sem pacote no mês` : ""}</CardDescription></div>
        <Link href="/influencers" className="text-sm font-medium underline">Abrir</Link>
      </CardHeader>
      <CardContent className="overflow-x-auto pt-2">
        {rows.length === 0 ? <p className="text-[13px] text-muted">Nenhuma influencer cadastrada.</p> : (
          <table className="w-full text-sm">
            <thead className="text-left text-[12px] text-muted"><tr>
              <th className="py-2 font-medium">Influencer</th><th className="py-2 font-medium">Pacote do mês</th><th className="py-2 text-right font-medium">Permuta</th>
              <th className="py-2 text-right font-medium">Retirado</th><th className="py-2 pl-4 text-right font-medium">Divulgações no mês</th><th className="py-2 pl-6 font-medium">Última divulgação</th><th className="py-2 text-right font-medium">Saldo</th></tr></thead>
            <tbody className="divide-y divide-border">{rows.map((r) => (
              <tr key={r.id}>
                <td className="py-2.5"><Link href={`/influencers?id=${r.id}`} className="hover:underline">{r.name}</Link></td>
                <td className="py-2.5">{r.cur ? `${r.cur.start_date ? formatDate(r.cur.start_date) : ""}${r.cur.end_date ? ` a ${formatDate(r.cur.end_date)}` : ""}` : <Badge variant="warning">sem pacote</Badge>}</td>
                <td className="py-2.5 text-right tabular">{r.cur ? formatBRL(r.cur.barter_value) : "—"}</td>
                <td className="py-2.5 text-right tabular">{r.cur ? formatBRL(r.usedMonth) : "—"}</td>
                <td className="py-2.5 text-right tabular">{r.cur ? r.postsMonth : "—"}</td>
                <td className="py-2.5 pl-6 text-muted">{r.last ? formatDate(r.last) : "nenhuma"}</td>
                <td className={cn("py-2.5 text-right font-medium tabular", r.balance > 0 ? "text-success" : r.balance < 0 ? "text-danger" : "text-muted")}>{formatBRL(r.balance)}</td>
              </tr>))}</tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}
