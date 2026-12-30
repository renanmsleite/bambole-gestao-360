import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { ARCHIVE_REASON, HIDDEN_SCREENS, MODULES, MAIN_NAV } from "@/lib/modules";

export const metadata: Metadata = { title: "Arquivo" };

/** Tudo o que saiu do menu principal continua aqui: nada foi apagado (dados, tabelas, API e permissões seguem iguais). */
export default async function ArquivoPage() {
  const s = await getSession();
  const p = s.permissions;
  const modules = MODULES.filter((m) => m.slug !== "configuracoes" && !MAIN_NAV.some((n) => n.slug === m.slug) && can(p, m.permission));
  const screens = HIDDEN_SCREENS.filter((h) => can(p, h.permission));
  return (
    <div className="max-w-3xl space-y-6">
      <p className="text-[13px] text-muted">O menu principal ficou só com o ERP da loja. Estes módulos e telas saíram do menu, mas <b>nada foi apagado</b>: os dados continuam no banco, as integrações e a API para IAs seguem funcionando, e tudo abre por aqui, pelo endereço ou pela busca (Ctrl+K).</p>
      <section>
        <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-subtle">Módulos</h2>
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
          {modules.map((m) => (
            <li key={m.slug}><Link href={m.href === "/" ? "/central" : m.href} className="flex items-center gap-3 px-3 py-2.5 hover:bg-surface-2/60">
              <m.icon className="size-4 shrink-0 text-subtle" />
              <span className="min-w-0 flex-1"><span className="block truncate text-sm">{m.href === "/" ? "Central de Comando (antiga)" : m.label}</span>
                <span className="block truncate text-[12px] text-muted">{ARCHIVE_REASON[m.slug] ?? m.summary}</span></span>
              <span className="text-[12px] text-subtle">Abrir →</span>
            </Link></li>))}
        </ul>
      </section>
      <section>
        <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-subtle">Telas ocultas dentro dos módulos</h2>
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
          {screens.map((h) => (
            <li key={h.href}><Link href={h.href} className="flex items-center gap-3 px-3 py-2.5 hover:bg-surface-2/60">
              <span className="min-w-0 flex-1"><span className="block truncate text-sm">{h.label}</span><span className="block truncate text-[12px] text-muted">{h.module} · {h.why}</span></span>
              <span className="text-[12px] text-subtle">Abrir →</span>
            </Link></li>))}
        </ul>
      </section>
    </div>
  );
}
