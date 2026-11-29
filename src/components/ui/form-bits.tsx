"use client";
import { useFormStatus } from "react-dom";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { Button, type ButtonProps } from "./button";
import type { ActionResult } from "@/lib/actions";

export function SubmitButton({ children, ...props }: ButtonProps) {
  const { pending } = useFormStatus();
  return <Button type="submit" loading={pending} {...props}>{children}</Button>;
}

export function FormMessage({ state }: { state: ActionResult<unknown> | null }) {
  if (!state) return null;
  if (state.ok && !state.message) return null;
  return (
    <div role={state.ok ? "status" : "alert"}
      className={`flex items-start gap-2 rounded-md border px-3 py-2 text-[13px] ${state.ok ? "border-success/30 bg-success/8 text-success" : "border-danger/30 bg-danger/8 text-danger"}`}>
      {state.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0" /> : <TriangleAlert className="mt-0.5 size-4 shrink-0" />}
      <span>{state.ok ? state.message : state.error}</span>
    </div>
  );
}

export function fieldError(state: ActionResult<unknown> | null, key: string) {
  return state && !state.ok ? state.fieldErrors?.[key] : undefined;
}
