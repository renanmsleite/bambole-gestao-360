"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { todayISO } from "@/lib/format";
import { dismissReminder, saveReminder } from "@/modules/agenda/actions";

export function ReminderForm() {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  return (
    <form className="grid gap-2 sm:grid-cols-[1fr_150px_110px_auto]" onSubmit={async (e) => {
      e.preventDefault(); const form = e.currentTarget; const f = Object.fromEntries(new FormData(form)) as Record<string, string>;
      setBusy(true); const r = await saveReminder(f); setBusy(false); if (r.ok) { toast.success(r.message); form.reset(); router.refresh(); } else toast.error(r.error);
    }}>
      <Input aria-label="Lembrete" name="title" placeholder="Ligar para a representante da Milon" />
      <Input aria-label="Data" name="date" type="date" defaultValue={todayISO()} /><Input aria-label="Hora" name="time" type="time" defaultValue="09:00" />
      <Button type="submit" loading={busy}><Bell />Lembrar</Button>
      <Textarea aria-label="Observação" name="notes" rows={1} placeholder="Observação (opcional)" className="sm:col-span-4" />
    </form>
  );
}
export function DismissButton({ id }: { id: string }) {
  const router = useRouter();
  return <Button size="sm" variant="ghost" onClick={async () => { const r = await dismissReminder(id); if (r.ok) router.refresh(); else toast.error(r.error); }}>Dispensar</Button>;
}
