"use client";
import * as React from "react";
import { Plus, ShoppingBag, ArrowDownRight, ArrowUpRight, CalendarCheck } from "lucide-react";
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownTrigger } from "@/components/ui/dropdown";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SaleForm } from "@/components/forms/sale-form";
import { EntryForm } from "@/components/forms/entry-form";
import { TaskForm } from "@/components/forms/task-form";
import { getQuickOptions, type QuickOptions } from "@/modules/shell/actions";
import { can, type PermissionMap } from "@/lib/permissions";

type Kind = "venda" | "pagar" | "receber" | "tarefa";
const TITLES: Record<Kind, string> = { venda: "Registrar venda", pagar: "Nova conta a pagar", receber: "Nova conta a receber", tarefa: "Nova tarefa" };

export function QuickCreate({ permissions }: { permissions: PermissionMap }) {
  const [kind, setKind] = React.useState<Kind | null>(null);
  const [options, setOptions] = React.useState<QuickOptions | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const items: { kind: Kind; label: string; icon: React.ElementType; allowed: boolean }[] = [
    { kind: "venda", label: "Venda", icon: ShoppingBag, allowed: can(permissions, "comercial", "create") },
    { kind: "receber", label: "Conta a receber", icon: ArrowDownRight, allowed: can(permissions, "financeiro", "create") },
    { kind: "pagar", label: "Conta a pagar", icon: ArrowUpRight, allowed: can(permissions, "financeiro", "create") },
    { kind: "tarefa", label: "Tarefa", icon: CalendarCheck, allowed: can(permissions, "agenda", "create") },
  ];
  const allowed = items.filter((i) => i.allowed);
  if (allowed.length === 0) return null;

  const openKind = async (k: Kind) => {
    setKind(k);
    setError(null);
    try { setOptions(await getQuickOptions()); } catch { setError("Não foi possível carregar os cadastros de apoio."); }
  };
  const close = () => setKind(null);

  return (
    <>
      <Dropdown>
        <DropdownTrigger asChild>
          <Button size="sm" className="h-9" aria-label="Cadastro rápido"><Plus /><span className="hidden sm:inline">Novo</span></Button>
        </DropdownTrigger>
        <DropdownContent>
          <DropdownLabel>Cadastro rápido</DropdownLabel>
          {allowed.map((i) => <DropdownItem key={i.kind} onSelect={() => openKind(i.kind)}><i.icon />{i.label}</DropdownItem>)}
        </DropdownContent>
      </Dropdown>
      <Dialog open={kind !== null} onOpenChange={(o) => !o && close()}>
        {kind && (
          <DialogContent title={TITLES[kind]} className={kind === "venda" ? "max-w-2xl" : undefined}>
            {error ? <p className="p-5 text-sm text-danger">{error}</p>
              : !options ? <div className="space-y-3 p-5"><Skeleton className="h-9" /><Skeleton className="h-9" /><Skeleton className="h-24" /></div>
              : kind === "venda" ? <SaleForm options={options} onDone={close} />
              : kind === "tarefa" ? <TaskForm options={options} onDone={close} />
              : <EntryForm kind={kind} options={options} onDone={close} />}
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
