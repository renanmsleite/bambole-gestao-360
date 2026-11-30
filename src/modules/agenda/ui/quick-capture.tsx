"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { captureInbox } from "@/modules/agenda/actions";

/** Captura rápida: ideia, tarefa, lembrete ou solicitação vai para a caixa de entrada. */
export function QuickCapture() {
  const router = useRouter();
  const [v, setV] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  return (
    <form className="flex w-full max-w-md gap-2" onSubmit={async (e) => {
      e.preventDefault(); if (!v.trim()) return; setBusy(true); const r = await captureInbox(v); setBusy(false);
      if (r.ok) { toast.success(r.message, { action: { label: "Organizar", onClick: () => router.push("/agenda/caixa-de-entrada") } }); setV(""); router.refresh(); } else toast.error(r.error);
    }}>
      <Input aria-label="Captura rápida" value={v} onChange={(e) => setV(e.target.value)} placeholder="Anote uma ideia, tarefa ou lembrete…" />
      <Button type="submit" size="sm" variant="outline" loading={busy}><Inbox />Capturar</Button>
    </form>
  );
}
