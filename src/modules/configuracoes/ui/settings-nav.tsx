"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function SettingsNav({ tabs, root = "/configuracoes" }: { tabs: { href: string; label: string }[]; root?: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Seções" className="-mx-1 flex gap-1 overflow-x-auto border-b border-border px-1">
      {tabs.map((t) => {
        const active = t.href === root ? pathname === t.href : pathname.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined}
            className={cn("-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-[13px] transition-colors",
              active ? "border-primary font-medium text-foreground" : "border-transparent text-muted hover:text-foreground")}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
