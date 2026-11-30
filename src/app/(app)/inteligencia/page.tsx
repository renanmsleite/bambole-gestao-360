import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { AiPanel } from "@/components/ai/ai-panel";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Inteligência Bambolê" };

export default async function IntelligencePage({ searchParams }: { searchParams: Promise<{ tema?: string }> }) {
  const s = await getSession();
  if (!can(s.permissions, "ia")) return <EmptyState title="Sem acesso à Inteligência Bambolê" />;
  const canBuy = can(s.permissions, "compras"), canSell = can(s.permissions, "comercial");
  const tema = (await searchParams).tema;
  const topic = tema === "compras" && canBuy ? "compras" : tema === "comercial" && canSell ? "comercial" : "geral";
  return (
    <div className="max-w-3xl">
      <PageHeader title="Inteligência Bambolê" description="Consultor estratégico com IA. Usa somente os indicadores reais que você tem permissão para ver; não altera dados, não aprova pedidos e não faz pagamentos." />
      {(canBuy || canSell) && (
        <div className="mb-3 flex gap-1 text-[13px]" role="tablist">
          {([["geral", "Visão geral", "/inteligencia", true], ["comercial", "Comercial", "/inteligencia?tema=comercial", canSell], ["compras", "Compras e fornecedores", "/inteligencia?tema=compras", canBuy]] as const).filter((x) => x[3]).map(([k, l, h]) => (
            <Link key={k} href={h} role="tab" aria-selected={topic === k} className={cn("rounded-md px-3 py-1.5", topic === k ? "bg-surface-2 font-medium" : "text-muted hover:bg-surface-2")}>{l}</Link>
          ))}
        </div>
      )}
      <Card className="overflow-hidden"><AiPanel key={topic} topic={topic} /></Card>
    </div>
  );
}
