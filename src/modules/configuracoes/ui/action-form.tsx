"use client";
import * as React from "react";
import { useActionState } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/actions";

/** Formulário padrão ligado a uma Server Action, com toast e erros por campo. */
export function ActionForm({ action, children, className, onSuccess, resetOnSuccess }: {
  action: (prev: ActionResult | null, form: FormData) => Promise<ActionResult>;
  children: (state: ActionResult | null) => React.ReactNode; className?: string; onSuccess?: () => void; resetOnSuccess?: boolean;
}) {
  const ref = React.useRef<HTMLFormElement>(null);
  const [state, formAction] = useActionState(async (prev: ActionResult | null, fd: FormData) => {
    const r = await action(prev, fd);
    if (r.ok) { toast.success(r.message ?? "Salvo."); if (resetOnSuccess) ref.current?.reset(); onSuccess?.(); }
    else toast.error(r.error);
    return r;
  }, null);
  return <form ref={ref} action={formAction} className={className} noValidate>{children(state)}</form>;
}
