"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, Users, Send, CheckCircle2, XCircle, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm";
import { waLink } from "@/lib/crm";
import { buildAudience, markRecipient, setCampaignStatus } from "@/modules/whatsapp/actions";
import { WaFormButton, useWaRun } from "@/modules/whatsapp/ui/form";
import { CAMPAIGN_KINDS } from "@/lib/whatsapp";

export function NewWaCampaign({ templates, segments, autos, campaigns }: { templates: { id: string; name: string }[]; segments: { id: string; name: string }[]; autos: [string, string][]; campaigns: { id: string; name: string }[] }) {
  const router = useRouter();
  return <WaFormButton action="campaign" title="Nova campanha de WhatsApp" onSaved={(id) => router.push(`/whatsapp/campanhas/${id}`)} defaults={{ kind: "reativacao", audience_auto: "inativos_90" }}
    trigger={<Button size="sm"><Plus />Nova campanha</Button>} fields={[
      { name: "name", label: "Nome" }, { name: "kind", label: "Tipo", type: "select", options: Object.entries(CAMPAIGN_KINDS) },
      { name: "audience_auto", label: "Público: segmento automático", type: "select", allowEmpty: true, options: autos },
      { name: "audience_segment", label: "e/ou segmento personalizado", type: "select", allowEmpty: true, options: segments.map((x) => [x.id, x.name]) },
      { name: "audience_min_days", label: "Sem comprar há pelo menos (dias)", type: "number" },
      { name: "campaign_id", label: "Campanha do Marketing (opcional)", type: "select", allowEmpty: true, options: campaigns.map((x) => [x.id, x.name]) },
      { name: "template_id", label: "Template de marketing aprovado (para envio pela API)", type: "select", allowEmpty: true, options: templates.map((x) => [x.id, x.name]) },
      { name: "message_text", label: "Mensagem para envio manual", type: "textarea", rows: 4, hint: "Sem condições promocionais vencidas. Use {nome} para o primeiro nome." }]} />;
}

export function CampaignActions({ id, status, canCreate, canApprove, hasRecipients }: { id: string; status: string; canCreate: boolean; canApprove: boolean; hasRecipients: boolean }) {
  const run = useWaRun();
  const [busy, setBusy] = React.useState(false);
  return (
    <div className="flex flex-wrap gap-2">
      {canCreate && ["rascunho", "aguardando_aprovacao"].includes(status) && <Button size="sm" variant="outline" loading={busy} onClick={async () => { setBusy(true); await run(buildAudience(id)); setBusy(false); }}><Users />Montar público</Button>}
      {canCreate && status === "rascunho" && hasRecipients && <Button size="sm" variant="outline" onClick={() => run(setCampaignStatus(id, "aguardando_aprovacao"))}><Send />Enviar para aprovação</Button>}
      {canApprove && ["rascunho", "aguardando_aprovacao"].includes(status) && hasRecipients && <ConfirmAction title="Aprovar campanha?" confirmLabel="Aprovar"
        description="Depois de aprovada, texto, template e público ficam travados. Os envios continuam sendo feitos por pessoas."
        onConfirm={() => run(setCampaignStatus(id, "aprovada")).then(() => undefined)} trigger={<Button size="sm"><CheckCircle2 />Aprovar</Button>} />}
      {canCreate && ["aprovada", "em_execucao"].includes(status) && <Button size="sm" variant="outline" onClick={() => run(setCampaignStatus(id, "concluida"))}>Concluir</Button>}
      {canCreate && !["concluida", "cancelada"].includes(status) && <Button size="sm" variant="ghost" onClick={() => run(setCampaignStatus(id, "cancelada"))}><XCircle />Cancelar</Button>}
    </div>
  );
}

export function RecipientRow({ campaignId, customer, phone, text, status, active }: { campaignId: string; customer: { id: string; name: string }; phone: string | null; text: string; status: string; active: boolean }) {
  const run = useWaRun();
  const msg = text.replaceAll("{nome}", customer.name.split(" ")[0] ?? "");
  const link = waLink(phone, msg);
  return (
    <li className="flex flex-wrap items-center gap-2 py-2 text-[13px]">
      <span className="flex-1">{customer.name}</span>
      <span className="text-[12px] text-muted">{({ pendente: "pendente", enviado_manual: "enviado (manual)", enviado_api: "enviado (API)", falhou: "falhou", respondeu: "respondeu", removido: "removido" } as Record<string, string>)[status]}</span>
      {active && status === "pendente" && <>
        {link && <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-3 text-[12px] hover:bg-surface-2"><MessageCircle className="size-4" />Abrir</a>}
        <Button size="sm" onClick={() => run(markRecipient(campaignId, customer.id, "enviado_manual"))}>Marcar enviado</Button>
        <Button size="sm" variant="ghost" onClick={() => run(markRecipient(campaignId, customer.id, "removido"))}>Remover</Button></>}
      {active && status.startsWith("enviado") && <Button size="sm" variant="ghost" onClick={() => run(markRecipient(campaignId, customer.id, "respondeu"))}>Respondeu</Button>}
    </li>
  );
}
