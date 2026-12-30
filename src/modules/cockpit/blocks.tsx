import * as React from "react";
import Link from "next/link";
import { PlugZap } from "lucide-react";
import { cn } from "@/lib/utils";

export function CockpitHeader({ title, description, aside }: { title: string; description?: string; aside?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-[22px] font-bold tracking-tight sm:text-[25px]">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {aside}
    </div>
  );
}

/** "há 5 min", "há 3 h", "em 12/12": quando a fonte foi atualizada. */
export function ago(iso: string | null | undefined) {
  if (!iso) return null;
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (m < 1) return "agora";
  if (m < 60) return `há ${m} min`;
  if (m < 48 * 60) return `há ${Math.round(m / 60)} h`;
  return `em ${new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(iso))}`;
}
/** Linha "Fonte: Kommo · atualizado há 3 min" exibida embaixo de cada número. */
export function sourceText(source: string, updated?: string | null) {
  const a = ago(updated);
  return a ? `${source} · atualizado ${a}` : source;
}
export const NO_SOURCE = "Fonte não conectada";
export const NO_DATA = "Sem dado";

export function Panel({ title, href, linkLabel = "Abrir", children, className, aside, source }: {
  title: string; href?: string; linkLabel?: string; children: React.ReactNode; className?: string; aside?: React.ReactNode; source?: string;
}) {
  return (
    <section className={cn("min-w-0 rounded-lg border border-border bg-surface p-4 shadow-card", className)}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <h2 className="text-sm font-bold tracking-tight">{title}</h2>
        {aside ?? (href && <Link href={href} className="text-[12px] text-muted hover:text-foreground">{linkLabel} →</Link>)}
      </div>
      {children}
      {source && <p className="mt-2 text-[11px] text-subtle">Fonte: {source}</p>}
    </section>
  );
}

/**
 * Número do cockpit. `empty` substitui o valor quando a fonte não está conectada ou não há registro
 * (nunca mostramos 0 como se fosse resultado). `source` diz de onde veio e quando foi atualizado.
 */
export function Stat({ label, value, hint, tone, href, source, empty }: {
  label: string; value?: React.ReactNode; hint?: React.ReactNode; tone?: "danger" | "success" | "warning"; href?: string; source?: string; empty?: string | null;
}) {
  const body = (
    <div className={cn("flex h-full min-w-0 flex-col rounded-lg border border-border bg-surface p-3 shadow-card sm:p-4", href && "transition-colors hover:border-border-strong")}>
      <p className="text-[12px] font-medium text-muted">{label}</p>
      {empty ? <p className="mt-1.5 text-[15px] font-medium text-subtle">{empty}</p>
        : <p className={cn("mt-1.5 truncate text-[17px] font-bold tracking-tight tabular sm:text-[22px]", tone === "danger" && "text-danger", tone === "success" && "text-success", tone === "warning" && "text-warning")}>{value}</p>}
      {hint && !empty && <p className="mt-1 text-[12px] text-subtle">{hint}</p>}
      {source && <p className="mt-auto pt-1.5 text-[11px] text-subtle">{source}</p>}
    </div>
  );
  return href ? <Link href={href} className="block h-full">{body}</Link> : body;
}

export function ConnectHint({ what, href, children }: { what: string; href: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-dashed border-border-strong bg-surface-2/40 p-4 text-[13px]">
      <PlugZap className="mt-0.5 size-4 shrink-0 text-subtle" />
      <div><p className="font-medium">{what}</p>{children && <p className="mt-0.5 text-muted">{children}</p>}
        <Link href={href} className="mt-1.5 inline-block text-[12px] font-medium text-primary hover:underline">Conectar agora →</Link></div>
    </div>
  );
}

export const hoursSince = (iso: string | null) => (iso ? Math.max(0, (Date.now() - Date.parse(iso)) / 3_600_000) : null);
export function waitLabel(iso: string | null) {
  const h = hoursSince(iso);
  if (h === null) return "—";
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${Math.round(h)} h`;
  return `${Math.round(h / 24)} dias`;
}
