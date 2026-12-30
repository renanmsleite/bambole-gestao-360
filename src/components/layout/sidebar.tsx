"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, NotebookPen, PanelLeftClose, PanelLeftOpen, Store } from "lucide-react";
import * as Tooltip from "@radix-ui/react-tooltip";
import { MAIN_NAV, MODULES, SETTINGS_NAV, type NavItem } from "@/lib/modules";
import { can, type PermissionMap } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import type { SupplierNavItem } from "@/lib/suppliers";
import { SupplierIcon } from "@/components/supplier-icon";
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

const KEY = "bb.sidebar.suppliers";
const listeners = new Set<() => void>();
const readOpen = () => { try { return localStorage.getItem(KEY) !== "0"; } catch { return true; } };
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
const writeOpen = (v: boolean) => {
  try { localStorage.setItem(KEY, v ? "1" : "0"); } catch { /* armazenamento indisponível */ }
  listeners.forEach((l) => l());
};

function Tip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal><Tooltip.Content side="right" sideOffset={8} className="z-50 rounded-md bg-foreground px-2 py-1 text-xs text-background">{label}</Tooltip.Content></Tooltip.Portal>
    </Tooltip.Root>
  );
}

/** Um ícone por fornecedor, logo abaixo de "Fornecedores". */
function SupplierLinks({ suppliers, collapsed, onNavigate }: { suppliers: SupplierNavItem[]; collapsed?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <ul id="menu-fornecedores" aria-label="Fornecedores" className={cn("grid grid-cols-1 gap-0.5", !collapsed && "mb-1 ml-[21px] border-l border-border pl-2")}>
      {suppliers.map((x) => {
        const active = pathname === `/fornecedores/${x.id}`;
        const link = (
          <Link href={`/fornecedores/${x.id}`} prefetch={false} onClick={onNavigate} aria-current={active ? "page" : undefined} aria-label={collapsed ? x.name : undefined}
            className={cn("flex min-h-10 items-center gap-2.5 rounded-[10px] px-2 text-[13px] transition-colors lg:min-h-9", active ? "bg-cream font-bold text-accent-foreground" : "text-foreground/85 hover:bg-surface-2", collapsed && "justify-center px-0")}>
            <SupplierIcon name={x.name} tone={x.tone} />{!collapsed && <span className="truncate" title={x.name}>{x.name}</span>}
          </Link>
        );
        return <li key={x.id}>{collapsed ? <Tip label={x.name}>{link}</Tip> : link}</li>;
      })}
    </ul>
  );
}

const NAV_ITEM = "group relative flex min-h-[42px] items-center gap-3 rounded-[10px] px-3 text-[13px] transition-colors";
const NAV_ACTIVE = "bg-cream font-bold text-accent-foreground before:absolute before:inset-y-2.5 before:left-0 before:w-[3px] before:rounded-full before:bg-mustard";
const NAV_IDLE = "text-foreground/85 hover:bg-surface-2";

export function NavList({ permissions, suppliers = [], notebooks = [], collapsed, onNavigate }: { permissions: PermissionMap; suppliers?: SupplierNavItem[]; notebooks?: { id: string; name: string }[]; collapsed?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname(), items = mainNav(permissions);
  const open = React.useSyncExternalStore(subscribe, readOpen, () => true);
  return (
    <nav aria-label="Menu principal" className={cn("grid grid-cols-1", collapsed ? "gap-3" : "gap-6")}>
      {[...new Set(items.map((m) => m.section))].map((section) => (
        <div key={section} className="grid grid-cols-1 gap-0.5">
          {!collapsed && <p className="mb-1.5 px-3 text-[11px] font-bold uppercase tracking-[0.12em] text-muted">{section}</p>}
          {items.filter((m) => m.section === section).map((m) => {
            const children = m.slug === "fornecedores" && suppliers.length > 0;
            // Com a lista aberta, quem fica marcado é o fornecedor
            const active = isActive(pathname, m) && !(children && open && suppliers.some((x) => pathname === `/fornecedores/${x.id}`));
            const link = (
              <Link key={m.slug} href={m.href} onClick={onNavigate} aria-current={active ? "page" : undefined} aria-label={collapsed ? m.label : undefined}
                className={cn(
                  NAV_ITEM,
                  active ? NAV_ACTIVE : NAV_IDLE,
                  collapsed && "justify-center px-0", children && !collapsed && "pr-11",
                )}>
                <m.icon className="size-[18px] shrink-0" strokeWidth={1.75} aria-hidden />
                {!collapsed && <span className="truncate">{m.label}</span>}
              </Link>
            );
            const item = collapsed ? <Tip key={m.slug} label={m.label}>{link}</Tip> : link;
            if (!children) return item;
            return (
              <div key={m.slug} className="grid grid-cols-1 gap-0.5">
                <div className="relative grid grid-cols-1">{item}
                  {!collapsed && (
                    <button type="button" onClick={() => writeOpen(!open)} aria-expanded={open} aria-controls="menu-fornecedores" aria-label={open ? "Esconder a lista de fornecedores" : "Mostrar a lista de fornecedores"}
                      className="absolute inset-y-0 right-0 grid w-10 place-items-center rounded-[10px] text-subtle hover:text-foreground"><ChevronDown className={cn("size-4 transition-transform", !open && "-rotate-90")} aria-hidden /></button>
                  )}
                </div>
                {open && <SupplierLinks suppliers={suppliers} collapsed={collapsed} onNavigate={onNavigate} />}
              </div>
            );
          })}
        </div>
      ))}
      {notebooks.length > 0 && (
        <div className="grid grid-cols-1 gap-0.5">
          {!collapsed && <p className="mb-1.5 px-3 text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Controles à parte</p>}
          {notebooks.map((x) => {
            const href = `/controles/${x.id}`, active = pathname === href;
            const link = (
              <Link href={href} onClick={onNavigate} aria-current={active ? "page" : undefined} aria-label={collapsed ? x.name : undefined}
                className={cn(NAV_ITEM, active ? NAV_ACTIVE : NAV_IDLE, collapsed && "justify-center px-0")}>
                <NotebookPen className="size-[18px] shrink-0" strokeWidth={1.75} aria-hidden />{!collapsed && <span className="truncate" title={x.name}>{x.name}</span>}
              </Link>
            );
            return <React.Fragment key={x.id}>{collapsed ? <Tip label={x.name}>{link}</Tip> : link}</React.Fragment>;
          })}
        </div>
      )}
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
        <NavList permissions={ctx.permissions} suppliers={ctx.suppliers} notebooks={ctx.notebooks} collapsed={collapsed} />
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
