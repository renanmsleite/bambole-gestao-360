"use client";
import * as React from "react";
import * as A from "@radix-ui/react-alert-dialog";
import { Button } from "./button";

/** Confirmação obrigatória para ações críticas. */
export function ConfirmAction({ trigger, title, description, confirmLabel = "Confirmar", danger, onConfirm }: {
  trigger: React.ReactNode; title: string; description: string; confirmLabel?: string; danger?: boolean;
  onConfirm: () => Promise<void> | void;
}) {
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  return (
    <A.Root open={open} onOpenChange={setOpen}>
      <A.Trigger asChild>{trigger}</A.Trigger>
      <A.Portal>
        <A.Overlay className="fixed inset-0 z-50 bg-black/30" />
        <A.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-lg border border-border bg-surface p-5 shadow-xl">
          <A.Title className="text-base font-semibold">{title}</A.Title>
          <A.Description className="mt-1.5 text-sm text-muted">{description}</A.Description>
          <div className="mt-5 flex justify-end gap-2">
            <A.Cancel asChild><Button variant="outline">Cancelar</Button></A.Cancel>
            <Button variant={danger ? "danger" : "default"} loading={busy}
              onClick={async () => { setBusy(true); try { await onConfirm(); setOpen(false); } finally { setBusy(false); } }}>
              {confirmLabel}
            </Button>
          </div>
        </A.Content>
      </A.Portal>
    </A.Root>
  );
}
