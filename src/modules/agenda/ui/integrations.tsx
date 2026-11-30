"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy, Link2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createFeedToken, revokeFeedToken } from "@/modules/agenda/actions";

export function FeedLink({ base, hasToken }: { base: string; hasToken: boolean }) {
  const router = useRouter();
  const [url, setUrl] = React.useState<string | null>(null);
  return (
    <div className="grid gap-2">
      {url && <div className="flex gap-2"><Input aria-label="Link do calendário" readOnly value={url} className="font-mono text-[12px]" />
        <Button size="sm" variant="outline" onClick={async () => { await navigator.clipboard.writeText(url); toast.success("Link copiado."); }}><Copy />Copiar</Button></div>}
      {url && <p className="text-[12px] text-warning">Guarde este link agora: por segurança ele não é exibido de novo. Quem tiver o link vê seus compromissos e tarefas.</p>}
      <div className="flex gap-2">
        <Button size="sm" onClick={async () => { const r = await createFeedToken(); if (r.ok) { setUrl(`${base}/api/agenda/ics?token=${r.data!.token}`); router.refresh(); } else toast.error(r.error); }}><Link2 />{hasToken ? "Gerar novo link" : "Gerar link do calendário"}</Button>
        {hasToken && <Button size="sm" variant="ghost" onClick={async () => { const r = await revokeFeedToken(); if (r.ok) { setUrl(null); toast.success(r.message); router.refresh(); } else toast.error(r.error); }}><XCircle />Revogar</Button>}
      </div>
    </div>
  );
}
