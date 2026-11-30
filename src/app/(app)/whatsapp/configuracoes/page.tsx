import type { Metadata } from "next";
import { headers } from "next/headers";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { waConfig } from "@/lib/whatsapp/cloud";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { loadAgents } from "@/modules/whatsapp/queries";
import { AgentToggle, WaSettingsForm } from "@/modules/whatsapp/ui/settings";

export const metadata: Metadata = { title: "Integração do WhatsApp" };

export default async function WaSettingsPage() {
  const s = await getSession();
  const supabase = await createClient();
  const [org, set, agents] = await Promise.all([
    supabase.from("organizations").select("wa_assignment_mode, wa_recovery_days, wa_response_target_min").eq("id", s.org.id).single(),
    supabase.from("wa_settings").select("*").eq("org_id", s.org.id).maybeSingle(), loadAgents(s.org.id)]);
  const h = await headers();
  const base = (process.env.NEXT_PUBLIC_SITE_URL || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host") ?? "SEU-DOMINIO"}`).replace(/\/$/, "");
  const c = waConfig();
  const api = c.ready && c.orgId === s.org.id;
  const canCfg = can(s.permissions, "whatsapp.config", "edit");
  const steps: [string, boolean][] = [
    ["Variáveis de ambiente da API no servidor", c.missing.length === 0],
    ["WHATSAPP_ORG_ID aponta para esta empresa", c.orgId === s.org.id],
    ["Webhook verificado pela Meta", Boolean(set.data?.webhook_verified_at)],
    ["Webhook recebendo eventos", Boolean(set.data?.last_webhook_at)],
  ];
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Card><CardHeader><div><CardTitle>API oficial do WhatsApp Business</CardTitle><CardDescription>{api ? "Ativa: mensagens chegam pelo webhook e podem ser enviadas pela plataforma, com as regras de janela, template e consentimento." : "Não configurada: a central funciona em modo manual."}</CardDescription></div>
        <Badge variant={api ? "success" : "warning"}>{api ? "ativa" : "modo manual"}</Badge></CardHeader>
        <CardContent className="grid gap-2 pt-2 text-[13px]">
          <ul className="grid gap-1">{steps.map(([l, ok]) => <li key={l} className="flex items-center gap-2"><span className={ok ? "text-success" : "text-muted"}>{ok ? "✓" : "○"}</span>{l}</li>)}</ul>
          {c.missing.length > 0 && <p className="text-[12px] text-muted">Variáveis ausentes no servidor: {c.missing.join(", ")}. Os valores nunca são exibidos aqui.</p>}
          {set.data?.webhook_verified_at && <p className="text-[12px] text-muted">Webhook verificado em {formatDateTime(set.data.webhook_verified_at)}{set.data.last_webhook_at ? ` · último evento ${formatDateTime(set.data.last_webhook_at)}` : ""}.</p>}
          <p className="text-[12px] text-muted">URL do webhook: <span className="font-mono">{base}/api/whatsapp/webhook</span></p>
          <p className="text-[12px]">Passo a passo completo (conta Meta, número, token permanente, webhook, templates e testes): <a className="underline" href="https://github.com/renanmsleite/bambole-gestao-360/blob/main/docs/WHATSAPP_ATIVACAO.md" target="_blank" rel="noopener noreferrer">docs/WHATSAPP_ATIVACAO.md</a></p>
        </CardContent></Card>
      <Card><CardHeader><CardTitle>Distribuição e metas</CardTitle></CardHeader><CardContent className="pt-2">
        <WaSettingsForm canEdit={canCfg} values={{ ...org.data, ...(set.data ?? {}) }} />
        <div className="mt-4 border-t border-border pt-3"><p className="mb-1 text-[12px] font-medium text-muted">Vendedores na distribuição automática</p>
          {agents.length === 0 ? <p className="text-[12px] text-muted">Nenhum vendedor com usuário vinculado. Vincule em Comercial › Cadastros › Vendedores.</p> : (
            <ul className="divide-y divide-border">{agents.map((a) => <li key={a.id} className="flex items-center justify-between py-1.5 text-[13px]"><span>{a.name}</span><AgentToggle id={a.id} on={a.wa_available} disabled={!canCfg} /></li>)}</ul>)}</div>
      </CardContent></Card>
    </div>
  );
}
