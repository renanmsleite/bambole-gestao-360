"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import * as D from "@radix-ui/react-dialog";
import { Search, CornerDownLeft } from "lucide-react";
import { globalSearch, type SearchHit } from "@/modules/shell/actions";
import { visibleModules } from "./sidebar";
import type { PermissionMap } from "@/lib/permissions";

const KIND_LABEL: Record<string, string> = { cliente: "Clientes", tarefa: "Tarefas", financeiro: "Financeiro", campanha: "Campanhas", marca: "Marcas", fornecedor: "Fornecedores" };

/** Resultados do financeiro abrem nas telas do menu. */
const target = (h: string) => h.replace("/financeiro/contas-a-pagar?", "/contas/lancamentos?status=todos&").replace(/^\/compras\/fornecedores\//, "/fornecedores/");

export function CommandSearch({ permissions }: { permissions: PermissionMap }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [hits, setHits] = React.useState<SearchHit[]>([]);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  React.useEffect(() => {
    if (query.trim().length < 2) return;
    const t = setTimeout(async () => {
      setLoading(true);
      try { setHits(await globalSearch(query)); } finally { setLoading(false); }
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  const activeHits = query.trim().length >= 2 ? hits : [];
  const go = (href: string) => { setOpen(false); setQuery(""); router.push(href); };
  const grouped = activeHits.reduce<Record<string, SearchHit[]>>((acc, h) => { (acc[h.kind] ??= []).push(h); return acc; }, {});

  return (
    <>
      <button onClick={() => setOpen(true)}
        className="flex h-9 w-9 items-center gap-2 rounded-md border border-border bg-surface px-2.5 text-[13px] text-subtle hover:border-border-strong sm:w-64 md:w-80"
        aria-label="Busca global">
        <Search className="size-4 shrink-0" />
        <span className="hidden sm:inline">Buscar na Bambolê…</span>
        <kbd className="ml-auto hidden rounded border border-border px-1.5 font-mono text-[10px] md:inline">Ctrl K</kbd>
      </button>
      <D.Root open={open} onOpenChange={setOpen}>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-50 bg-black/30" />
          <D.Content className="fixed left-1/2 top-[12vh] z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-lg border border-border bg-surface shadow-2xl">
            <D.Title className="sr-only">Busca global</D.Title>
            <D.Description className="sr-only">Pesquise módulos, clientes, tarefas, lançamentos e campanhas</D.Description>
            <Command shouldFilter={false} label="Busca global">
              <div className="flex items-center gap-2 border-b border-border px-4">
                <Search className="size-4 text-subtle" />
                <Command.Input value={query} onValueChange={setQuery} placeholder="Busque contas, boletos, fornecedores…"
                  className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-subtle" />
              </div>
              <Command.List className="max-h-[60vh] overflow-y-auto p-2">
                {loading && <Command.Loading><p className="px-3 py-2 text-[13px] text-muted">Buscando…</p></Command.Loading>}
                {query.trim().length >= 2 && !loading && activeHits.length === 0 && (
                  <Command.Empty className="px-3 py-6 text-center text-[13px] text-muted">Nenhum resultado para “{query}”.</Command.Empty>
                )}
                {Object.entries(grouped).map(([kind, items]) => (
                  <Command.Group key={kind} heading={KIND_LABEL[kind] ?? kind} className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-subtle">
                    {items.map((h) => (
                      <Command.Item key={h.kind + h.id + h.title} value={h.kind + h.id} onSelect={() => go(target(h.href))}
                        className="flex cursor-pointer items-center justify-between rounded-md px-3 py-2 text-sm data-[selected=true]:bg-surface-2">
                        <span className="truncate">{h.title}</span>
                        <span className="ml-3 shrink-0 text-[12px] text-muted">{h.subtitle}</span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                ))}
                <Command.Group heading="Módulos" className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-subtle">
                  {visibleModules(permissions)
                    .filter((m) => !query || m.label.toLowerCase().includes(query.toLowerCase()))
                    .map((m) => (
                      <Command.Item key={m.slug} value={"mod-" + m.slug} onSelect={() => go(m.href)}
                        className="flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm data-[selected=true]:bg-surface-2">
                        <m.icon className="size-4 text-subtle" />{m.label}
                        <CornerDownLeft className="ml-auto size-3.5 text-subtle opacity-0 [[data-selected=true]_&]:opacity-100" />
                      </Command.Item>
                    ))}
                </Command.Group>
              </Command.List>
            </Command>
          </D.Content>
        </D.Portal>
      </D.Root>
    </>
  );
}
