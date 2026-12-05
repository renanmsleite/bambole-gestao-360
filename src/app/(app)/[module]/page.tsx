import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { CircleCheck } from "lucide-react";
import { MODULES, moduleBySlug } from "@/lib/modules";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";

const RESERVED = new Set(["central", "configuracoes", "inteligencia", "financeiro", "compras", "comercial", "marketing", "clientes", "estoque", "whatsapp", "agenda", "equipe", "ecommerce", "biblioteca", "socios", "influencers"]);

export function generateStaticParams() {
  return MODULES.filter((m) => !RESERVED.has(m.slug)).map((m) => ({ module: m.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ module: string }> }): Promise<Metadata> {
  const m = moduleBySlug((await params).module);
  return { title: m?.label ?? "Módulo" };
}

const AVAILABLE_NOW: Record<string, string[]> = {
  comercial: ["Registro de vendas com itens, marcas, canal, vendedor e parcelamento (Novo › Venda)", "Recebíveis gerados automaticamente no financeiro", "Indicadores de vendas por canal, marca e vendedor na Central"],
  agenda: ["Criação de tarefas com prioridade, prazo e responsável (Novo › Tarefa)", "Notificação automática para quem recebe a tarefa", "Tarefas prioritárias com conclusão na Central"],
  financeiro: ["Contas a pagar e a receber (Novo › Conta)", "Baixa de vencimentos na Central", "Saldo, atraso e fluxo de caixa calculados na Central"],
};

/** Página honesta para departamentos ainda não construídos: mostra o que já funciona e o que vem. */
export default async function ModulePage({ params }: { params: Promise<{ module: string }> }) {
  const { module: slug } = await params;
  const m = moduleBySlug(slug);
  if (!m || RESERVED.has(m.slug)) notFound();
  const s = await getSession();
  if (!can(s.permissions, m.permission)) {
    return <EmptyState title="Sem acesso a este módulo" description="Peça a um proprietário ou administrador para liberar o acesso em Configurações › Permissões." />;
  }
  const now = AVAILABLE_NOW[m.slug] ?? [];
  return (
    <div className="max-w-3xl">
      <PageHeader title={m.label} description={m.summary}
        actions={<Badge variant={m.status === "planejado" ? "outline" : "accent"}>{m.status === "planejado" ? `Fase ${m.phase} do roadmap` : "Parcialmente disponível"}</Badge>} />
      {now.length > 0 && (
        <Card className="mb-4">
          <CardContent className="pt-5">
            <p className="mb-3 text-sm font-medium">Já funciona hoje</p>
            <ul className="space-y-2">{now.map((t) => <li key={t} className="flex gap-2 text-sm"><CircleCheck className="mt-0.5 size-4 shrink-0 text-success" />{t}</li>)}</ul>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardContent className="pt-5">
          <p className="mb-3 text-sm font-medium">Planejado para este departamento</p>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted">{m.planned.map((t) => <li key={t}>{t}</li>)}</ul>
          <p className="mt-4 text-[13px] text-subtle">A estrutura de dados, permissões e auditoria deste módulo já existe no banco. A tela completa entra na fase {m.phase}. Veja o <Link href="/configuracoes/sobre" className="underline">roadmap</Link>.</p>
        </CardContent>
      </Card>
    </div>
  );
}
