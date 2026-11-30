import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CrmSettingsForm } from "@/modules/crm/ui/settings";

export const metadata: Metadata = { title: "Regras do CRM" };

export default async function CrmSettingsPage() {
  const s = await getSession();
  const supabase = await createClient();
  const { data } = await supabase.from("organizations").select("crm_new_days, crm_vip_min_spent, crm_recurrent_min_orders, crm_auto_post_sale, crm_thanks_days, crm_satisfaction_days").eq("id", s.org.id).single();
  return (
    <div className="grid gap-3 lg:grid-cols-[1fr_380px]">
      <Card><CardHeader><div><CardTitle>Regras de segmentação e pós-venda</CardTitle><CardDescription>Valem para todos os painéis do CRM, a fila do dia e as tarefas automáticas.</CardDescription></div></CardHeader>
        <CardContent className="pt-2"><CrmSettingsForm values={data ?? {}} canEdit={["proprietario", "administrador"].includes(s.role)} /></CardContent></Card>
      <Card><CardHeader><CardTitle>Integrações</CardTitle></CardHeader>
        <CardContent className="grid gap-2 pt-2 text-[13px] text-muted">
          <p><strong className="text-foreground">Comercial:</strong> toda venda (manual, importada ou do ERP) com cliente alimenta histórico, métricas, pós-venda e fidelidade. Cancelamentos estornam pontos e cancelam tarefas.</p>
          <p><strong className="text-foreground">Marketing:</strong> segmentos exportam só o público que consentiu; campanhas usam condições vigentes.</p>
          <p><strong className="text-foreground">WhatsApp:</strong> hoje por link (wa.me) aberto pela vendedora. Envio pela API oficial do WhatsApp Business exige conta aprovada pela Meta, modelos aprovados e consentimento; ainda não está conectado, e nada é disparado automaticamente.</p>
          <p><strong className="text-foreground">E-commerce:</strong> pedidos do site entram pela importação de vendas (canal e-commerce) até a integração direta com voudebambole.com.br.</p>
        </CardContent></Card>
    </div>
  );
}
