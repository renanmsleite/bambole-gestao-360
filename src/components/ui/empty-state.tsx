import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function EmptyState({ icon: Icon, title, description, action, className, compact }: {
  icon?: LucideIcon; title: string; description?: string; action?: React.ReactNode; className?: string; compact?: boolean;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-lg border border-dashed border-border-strong text-center",
      compact ? "gap-1.5 px-4 py-6" : "gap-2 px-6 py-10", className)}>
      {Icon && <div className="mb-1 rounded-full bg-surface-2 p-2.5"><Icon className="size-5 text-muted" aria-hidden /></div>}
      <p className="text-sm font-medium">{title}</p>
      {description && <p className="max-w-sm text-[13px] text-muted">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
