import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { AiPanel } from "@/components/ai/ai-panel";

export const metadata: Metadata = { title: "Inteligência Bambolê" };

export default async function IntelligencePage() {
  const s = await getSession();
  if (!can(s.permissions, "ia")) return <EmptyState title="Sem acesso à Inteligência Bambolê" />;
  return (
    <div className="max-w-3xl">
      <PageHeader title="Inteligência Bambolê" description="Consultor estratégico com IA. Usa somente os indicadores reais que você tem permissão para ver; não altera dados." />
      <Card className="overflow-hidden"><AiPanel /></Card>
    </div>
  );
}
