"use client";
import * as React from "react";
import { Sidebar } from "./sidebar";
import { Header } from "./header";
import type { ShellContext } from "./types";

const KEY = "bb.sidebar.collapsed";
const listeners = new Set<() => void>();
const readCollapsed = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
const writeCollapsed = (v: boolean) => {
  try { localStorage.setItem(KEY, v ? "1" : "0"); } catch { /* armazenamento indisponível */ }
  listeners.forEach((l) => l());
};

export function AppShell({ ctx, children }: { ctx: ShellContext; children: React.ReactNode }) {
  // Preferência do menu recolhido persistida por navegador (estado leve, não crítico)
  const collapsed = React.useSyncExternalStore(subscribe, readCollapsed, () => false);
  return (
    <div className="flex min-h-dvh">
      <Sidebar permissions={ctx.permissions} collapsed={collapsed} onToggle={() => writeCollapsed(!collapsed)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <React.Suspense fallback={<div className="h-14 border-b border-border" />}>
          <Header ctx={ctx} />
        </React.Suspense>
        <main id="conteudo" className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
