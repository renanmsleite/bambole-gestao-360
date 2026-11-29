import { BrandMark } from "@/components/layout/brand";
import { isSupabaseConfigured } from "@/lib/env";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default function SetupPendingPage() {
  if (isSupabaseConfigured()) redirect("/login");
  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <div className="w-full max-w-lg rounded-lg border border-border bg-surface p-8">
        <BrandMark className="mb-5 size-10" />
        <h1 className="text-lg font-semibold">Configuração do banco de dados pendente</h1>
        <p className="mt-2 text-sm text-muted">A aplicação precisa de um projeto Supabase para funcionar. Nenhuma tela simula dados sem banco.</p>
        <ol className="mt-5 list-decimal space-y-2 pl-5 text-sm">
          <li>Crie um projeto em supabase.com (região São Paulo).</li>
          <li>Aplique as migrations de <code className="rounded bg-surface-2 px-1">supabase/migrations</code>.</li>
          <li>Preencha <code className="rounded bg-surface-2 px-1">NEXT_PUBLIC_SUPABASE_URL</code> e <code className="rounded bg-surface-2 px-1">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> no <code className="rounded bg-surface-2 px-1">.env.local</code> ou na Vercel.</li>
          <li>Reinicie o servidor. Passo a passo completo no README.md.</li>
        </ol>
      </div>
    </main>
  );
}
