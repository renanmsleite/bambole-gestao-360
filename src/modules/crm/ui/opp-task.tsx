"use client";
import { CalendarPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createTask } from "@/modules/crm/actions";
import { useCrmRun } from "@/modules/crm/ui/form";

export function OppTaskButton({ customerId, kind, reason, today }: { customerId: string; kind: string; reason: string; today: string }) {
  const run = useCrmRun();
  return <Button size="sm" variant="ghost" title="Agendar na fila de hoje" onClick={() => run(createTask({ customer_id: customerId, kind, reason, due_date: today }))}><CalendarPlus />Agendar</Button>;
}
