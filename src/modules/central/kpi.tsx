import * as React from "react";
import Link from "next/link";
import { Lock } from "lucide-react";
import { cn } from "@/lib/utils";

export function Kpi({ label, value, hint, tone, href, className }: {
  label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: "danger" | "success" | "warning"; href?: string; className?: string;
}) {
  const body = (
    <div className={cn("h-full rounded-lg border border-border bg-surface p-4 transition-colors", href && "hover:border-border-strong", className)}>
      <p className="text-[12px] font-medium text-muted">{label}</p>
      <p className={cn("mt-1.5 text-xl font-semibold tracking-tight tabular",
        tone === "danger" && "text-danger", tone === "success" && "text-success", tone === "warning" && "text-warning")}>{value}</p>
      {hint && <p className="mt-1 text-[12px] text-subtle">{hint}</p>}
    </div>
  );
  return href ? <Link href={href} className="block h-full">{body}</Link> : body;
}

export function NoAccess({ label }: { label: string }) {
  return (
    <div className="flex h-full flex-col justify-center rounded-lg border border-dashed border-border-strong p-4">
      <p className="text-[12px] font-medium text-muted">{label}</p>
      <p className="mt-1.5 flex items-center gap-1.5 text-[13px] text-subtle"><Lock className="size-3.5" />Sem permissão</p>
    </div>
  );
}

export function SectionTitle({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="mb-3 mt-8 flex items-center justify-between first:mt-0">
      <h2 className="text-[13px] font-semibold uppercase tracking-wide text-subtle">{children}</h2>
      {aside}
    </div>
  );
}
