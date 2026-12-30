"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen, Store } from "lucide-react";
import * as Tooltip from "@radix-ui/react-tooltip";
import { MAIN_NAV, MODULES, SETTINGS_NAV, type NavItem } from "@/lib/modules";
import { can, type PermissionMap } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { BrandLockup } from "./brand";
import { UserMenu } from "./user-menu";
import type { ShellContext } from "./types";

/** Menu principal: ERP da loja + Configurações (os demais módulos ficam em Configurações → Arquivo). */
export function mainNav(permissions: PermissionMap): NavItem[] {
  return [...MAIN_NAV, SETTINGS_NAV].filter((n) => n.anyOf.some((k) => can(permissions, k, "view")));
}

/** Para a busca (Ctrl+K): telas do menu + todos os módulos que a pessoa pode abrir, inclusive os arquivados. */
export function visibleModules(permissions: PermissionMap): NavItem[] {
  const main = MAIN_NAV.filter((n) => n.anyOf.some((k) => can(permissions, k, "view")));
  const rest = MODULES.filter((m) => m.slug !== "central" && !MAIN_NAV.some((n) => n.slug === m.slug) && can(permissions, m.permission, "view"))
    .map((m) => ({ slug: m.slug, href: m.href, label: m.label, icon: m.icon, anyOf: [m.permission], section: "Arquivo" }));
  return [...main, ...rest];
}

function isActive(pathname: string, m: NavItem) {
  return m.href === "/" ? pathname === "/" : pathname === m.href || pathname.startsWith(m.href + "/") || Boolean(m.also?.some((h) => pathname.startsWith(h)));
}

export function NavList({ permissions, collapsed, onNavigate }: { permissions: PermissionMap; collapsed?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname(), items = mainNav(permissions);
  return (
    <nav aria-label="Menu principal" className={cn("grid", collapsed ? "gap-3" : "gap-6")}>
      {[...new Set(items.map((m) => m.section))].map((section) => (
        <div key={section} className="grid gap-0.5">
          {!collapsed && <p className="mb-1.5 px-3 text-[11px] font-bold uppercase tracking-[0.12em] text-muted">{section}</p>}
          {items.filter((m) => m.section === section).map((m) => {
            const active = isActive(pathname, m);
            const link = (
              <Link key={m.slug} href={m.href} onClick={onNavigate} aria-current={active ? "page" : undefined} aria-label={collapsed ? m.label : undefined}
                className={cn(
                  "group relative flex min-h-[42px] items-center gap-3 rounded-[10px] px-3 text-[13px] transition-colors",
                  active ? "bg-cream font-bold text-accent-foreground before:absolute before:inset-y-2.5 before:left-0 before:w-[3px] before:rounded-full before:bg-mustard" : "text-foreground/85 hover:bg-surface-2",
                  collapsed && "justify-center px-0",
                )}>
                <m.icon className="size-[18px] shrink-0" strokeWidth={1.75} aria-hidden />
                {!collapsed && <span className="truncate">{m.label}</span>}
              </Link>
            );
            if (!collapsed) return link;
            return (
              <Tooltip.Root key={m.slug}>
                <Tooltip.Trigger asChild>{link}</Tooltip.Trigger>
                <Tooltip.Portal>
                  <Tooltip.Content side="right" sideOffset={8} className="z-50 rounded-md bg-foreground px-2 py-1 text-xs text-background">{m.label}</Tooltip.Content>
                </Tooltip.Portal>
              </Tooltip.Root>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

/** Loja e unidade em uso. */
export function StoreCard({ ctx }: { ctx: ShellContext }) {
  const unit = ctx.units.find((u) => u.id === ctx.unitId) ?? (ctx.units.length === 1 ? ctx.units[0] : null);
  return (
    <div className="flex items-center gap-2.5 rounded-lg border border-border bg-surface-2/60 p-2.5">
      <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-accent text-accent-foreground"><Store className="size-[18px]" strokeWidth={1.75} aria-hidden /></span>
      <span className="min-w-0 leading-snug"><b className="block truncate text-[13px]">{ctx.org.name}</b><span className="block truncate text-[12px] text-muted">{unit?.name ?? "Todas as unidades"}</span></span>
    </div>
  );
}

export function Sidebar({ ctx, collapsed, onToggle }: { ctx: ShellContext; collapsed: boolean; onToggle: () => void }) {
  return (
    <aside className={cn("sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-border bg-surface transition-[width] duration-200 lg:flex", collapsed ? "w-[72px]" : "w-[244px]")}>
      <div className={cn("flex justify-center", collapsed ? "pb-5 pt-4" : "px-7 pb-5 pt-6")}><Link href="/" aria-label="Visão geral"><BrandLockup collapsed={collapsed} /></Link></div>
      <div className={cn("flex-1 overflow-y-auto pb-4", collapsed ? "px-3" : "px-4")}>
        {!collapsed && <div className="mb-6"><StoreCard ctx={ctx} /></div>}
        <NavList permissions={ctx.permissions} collapsed={collapsed} />
      </div>
      <div className={cn("flex items-center gap-1 border-t border-border py-3", collapsed ? "flex-col" : "px-4")}>
        <UserMenu ctx={ctx} full={!collapsed} />
        <button onClick={onToggle} className="rounded-md p-2 text-subtle hover:bg-surface-2 hover:text-foreground" aria-label={collapsed ? "Expandir menu" : "Recolher menu"}>
          {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
        </button>
      </div>
    </aside>
  );
}
