import * as React from "react";
import { cn } from "@/lib/utils";

export const fieldClass =
  "flex h-9 w-full rounded-md border border-border-strong bg-surface px-3 text-sm placeholder:text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:border-ring disabled:opacity-50 aria-[invalid=true]:border-danger";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => <input ref={ref} className={cn(fieldClass, className)} {...props} />,
);
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => <textarea ref={ref} className={cn(fieldClass, "h-auto min-h-20 py-2", className)} {...props} />,
);
Textarea.displayName = "Textarea";

/** Select nativo estilizado: acessível, funciona em celular e dentro de formulários server-side. */
export const NativeSelect = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <select ref={ref} className={cn(fieldClass, "appearance-none bg-[length:16px] bg-[right_8px_center] bg-no-repeat pr-8", className)}
      style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%237A6A60' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }}
      {...props}>
      {children}
    </select>
  ),
);
NativeSelect.displayName = "NativeSelect";

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("text-[13px] font-medium text-foreground", className)} {...props} />;
}

export function Field({ label, htmlFor, error, hint, children, className }:
  { label: string; htmlFor?: string; error?: string; hint?: string; children: React.ReactNode; className?: string }) {
  const msg = error ? <p className="text-xs text-danger" role="alert">{error}</p> : hint ? <p className="text-xs text-muted">{hint}</p> : null;
  if (!htmlFor) {
    // Sem id explícito: o <label> envolve o campo e garante a associação acessível
    return (
      <div className={cn("grid gap-1.5", className)}>
        <label className="grid gap-1.5"><span className={cn("text-[13px] font-medium text-foreground", !label && "sr-only")}>{label}</span>{children}</label>
        {msg}
      </div>
    );
  }
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {msg}
    </div>
  );
}
