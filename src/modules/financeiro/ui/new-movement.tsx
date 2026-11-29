"use client";
import * as React from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { EntryEditor } from "./entry-editor";

export function NewMovementButtons() {
  const [kind, setKind] = React.useState<"pagar" | "receber" | null>(null);
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setKind("receber")}><ArrowDownRight />Entrada</Button>
      <Button size="sm" variant="outline" onClick={() => setKind("pagar")}><ArrowUpRight />Saída</Button>
      <Dialog open={kind !== null} onOpenChange={(o) => !o && setKind(null)}>
        {kind && <DialogContent title={kind === "pagar" ? "Registrar saída" : "Registrar entrada"} description="Marque “Já foi paga/recebida” para movimentar o caixa agora; sem marcar, fica como previsão." className="max-w-2xl">
          <EntryEditor kind={kind} onDone={() => setKind(null)} />
        </DialogContent>}
      </Dialog>
    </>
  );
}
