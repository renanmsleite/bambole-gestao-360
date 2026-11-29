"use client";
import * as React from "react";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { toggleSupplier } from "@/modules/compras/actions";
import { ConfirmAction } from "@/components/ui/confirm";
import { SupplierForm, type SupplierRecord } from "./supplier-form";

export function SupplierActions({ supplier, active, brands, reps, canEdit }: { supplier: SupplierRecord; active: boolean; brands: { id: string; name: string }[]; reps: { id: string; name: string }[]; canEdit: boolean }) {
  const [open, setOpen] = React.useState(false);
  const router = useRouter();
  if (!canEdit) return null;
  return (
    <div className="flex gap-2">
      <ConfirmAction danger={active} title={active ? "Desativar fornecedor?" : "Reativar fornecedor?"} confirmLabel={active ? "Desativar" : "Reativar"}
        description={active ? "Ele deixa de aparecer em novos pedidos. Histórico, pedidos e contas continuam preservados." : "Volta a aparecer em novos pedidos."}
        onConfirm={async () => { const r = await toggleSupplier(supplier.id!, !active); if (r.ok) { toast.success(r.message); router.refresh(); } else toast.error(r.error); }}
        trigger={<Button variant="outline" size="sm">{active ? "Desativar" : "Reativar"}</Button>} />
      <Button size="sm" onClick={() => setOpen(true)}><Pencil />Editar ficha</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        {open && <DialogContent title="Editar fornecedor" className="max-w-3xl"><SupplierForm supplier={supplier} brands={brands} reps={reps} onDone={() => setOpen(false)} /></DialogContent>}
      </Dialog>
    </div>
  );
}
