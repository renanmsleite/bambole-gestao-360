"use client";
import * as React from "react";
import { Plus, Receipt, ShoppingBag } from "lucide-react";
import { Dropdown, DropdownContent, DropdownItem, DropdownTrigger } from "@/components/ui/dropdown";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { EntryEditor } from "@/modules/financeiro/ui/entry-editor";
import { DayForm } from "@/modules/loja/ui/day-form";
import { can, type PermissionMap } from "@/lib/permissions";

export function QuickCreate({ permissions }: { permissions: PermissionMap }) {
  const [kind, setKind] = React.useState<"conta" | "dia" | null>(null);
  if (!can(permissions, "financeiro", "create")) return null;
  const close = () => setKind(null);
  return (
    <>
      <Dropdown>
        <DropdownTrigger asChild>
          <Button size="sm" className="h-9" aria-label="Cadastro rápido"><Plus /><span className="hidden sm:inline">Novo</span></Button>
        </DropdownTrigger>
        <DropdownContent>
          <DropdownItem onSelect={() => setKind("conta")}><Receipt />Conta ou boleto</DropdownItem>
          <DropdownItem onSelect={() => setKind("dia")}><ShoppingBag />Vendas do dia</DropdownItem>
        </DropdownContent>
      </Dropdown>
      <Dialog open={kind !== null} onOpenChange={(o) => !o && close()}>
        {kind === "conta" && <DialogContent title="Nova conta a pagar" className="max-w-2xl"><EntryEditor kind="pagar" onDone={close} /></DialogContent>}
        {kind === "dia" && <DialogContent title="Lançar vendas do dia"><DayForm onDone={close} /></DialogContent>}
      </Dialog>
    </>
  );
}
