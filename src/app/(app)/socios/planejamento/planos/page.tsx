import { Fragment } from "react";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { formatBRL, formatDate, todayISO } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePartner } from "@/modules/socios/access";
import { loadObjectiveOptions } from "@/modules/socios/queries";
import { PLAN_STATUS } from "@/modules/socios/fields";
import { DeleteButton, SocForm } from "@/modules/socios/ui/controls";

export const metadata: Metadata = { title: "Planos de ação" };

export default async function ActionPlansPage() {
  const s = await requirePartner();
  const supabase = await createClient();
  const today = todayISO();
  const [plans, objOpts] = await Promise.all([
    supabase.from("action_plans").select("id, objective_id, title, why, where_txt, due_on, who, how, how_much, status, progress").eq("org_id", s.org.id).order("status").order("due_on", { nullsFirst: false }),
    loadObjectiveOptions(s.org.id),
  ]);
  const objName = new Map(objOpts);
  const rows = plans.data ?? [];
  const open = rows.filter((p) => p.status === "planejado" || p.status === "em_andamento");
  const late = open.filter((p) => p.due_on && p.due_on < today);
  const budget = open.reduce((a, p) => a + Number(p.how_much ?? 0), 0);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-muted">{open.length} em aberto · {late.length} atrasado(s) · orçamento em aberto {formatBRL(budget)}</p>
        <SocForm kind="plan" variant="default" opts={{ objectives: objOpts }} defaults={{ status: "planejado", progress: 0 }} />
      </div>
      {rows.length === 0 ? <Card><CardContent className="py-4 text-[13px] text-muted">Cada plano segue o 5W2H: o quê, por quê, onde, quando, quem, como e quanto custa. Vincule ao objetivo estratégico que ele sustenta.</CardContent></Card>
        : <div className="grid gap-3 lg:grid-cols-2">{rows.map((p) => { const isLate = (p.status === "planejado" || p.status === "em_andamento") && p.due_on && p.due_on < today; return (
          <Card key={p.id}><CardHeader><CardTitle>{p.title}</CardTitle><div className="flex items-center gap-1"><Badge variant={p.status === "concluido" ? "success" : isLate ? "danger" : p.status === "cancelado" ? "default" : "outline"}>{isLate ? "Atrasado" : PLAN_STATUS[p.status]}</Badge>
            <SocForm kind="plan" edit row={p} opts={{ objectives: objOpts }} /><DeleteButton kind="plan" id={p.id} what="o plano" /></div></CardHeader>
            <CardContent className="grid gap-1 pt-1 text-[13px]">
              {p.objective_id && <p className="text-[12px] text-muted">Objetivo: {objName.get(p.objective_id) ?? "—"}</p>}
              <dl className="grid grid-cols-[90px_1fr] gap-x-2 gap-y-0.5">
                {([["Por quê", p.why], ["Onde", p.where_txt], ["Quando", p.due_on ? formatDate(p.due_on) : null], ["Quem", p.who], ["Como", p.how], ["Quanto", p.how_much !== null ? formatBRL(p.how_much) : null]] as const)
                  .filter(([, v]) => v).map(([l, v]) => <Fragment key={l}><dt className="text-muted">{l}</dt><dd className="whitespace-pre-line">{v}</dd></Fragment>)}
              </dl>
              <div className="mt-1 flex items-center gap-2"><div className="h-1.5 flex-1 rounded-full bg-surface-2"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${p.progress}%` }} /></div><span className="tabular text-[11px]">{p.progress}%</span></div>
            </CardContent></Card>); })}</div>}
    </div>
  );
}
