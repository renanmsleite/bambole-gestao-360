"use client";
import * as React from "react";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { TEMPLATE_CATEGORY } from "@/lib/whatsapp";
import { removeRow, setTemplateStatus } from "@/modules/whatsapp/actions";
import { WaFormButton, useWaRun, type WaField } from "@/modules/whatsapp/ui/form";
import { useRouter } from "next/navigation";

const tplFields: WaField[] = [
  { name: "name", label: "Nome (igual ao da Meta)", placeholder: "pos_venda_agradecimento", hint: "Minúsculas, números e _" }, { name: "category", label: "Categoria", type: "select", options: Object.entries(TEMPLATE_CATEGORY) },
  { name: "language", label: "Idioma", type: "select", options: [["pt_BR", "Português (Brasil)"]] }, { name: "header_text", label: "Cabeçalho (opcional)" },
  { name: "body", label: "Texto", type: "textarea", rows: 5, hint: "Variáveis: {{1}}, {{2}}… Sem condições promocionais vencidas." },
  { name: "footer_text", label: "Rodapé (opcional)", placeholder: "Responda SAIR para não receber ofertas" },
  { name: "example_values", label: "Exemplos das variáveis (separe com |)", placeholder: "Maria | conjunto Kyly", span: 2 },
];
export function NewTemplate() { return <WaFormButton action="template" title="Novo template" fields={tplFields} defaults={{ category: "utility", language: "pt_BR" }} trigger={<Button size="sm"><Plus />Novo template</Button>} />; }
export function EditTemplate({ row }: { row: Record<string, unknown> & { id: string } }) {
  return <WaFormButton action="template" title="Editar template" fields={tplFields} row={{ ...row, example_values: ((row.example_values as string[]) ?? []).join(" | ") }} trigger={<Button size="sm" variant="ghost" aria-label="Editar"><Pencil /></Button>} />;
}
export function TemplateStatus({ id, status, canConfig }: { id: string; status: string; canConfig: boolean }) {
  const run = useWaRun();
  const [open, setOpen] = React.useState(false);
  const [metaId, setMetaId] = React.useState("");
  if (!canConfig) return null;
  return (<div className="flex gap-1">
    {status === "rascunho" && <Button size="sm" variant="outline" onClick={() => run(setTemplateStatus(id, "em_analise"))}>Enviado à Meta</Button>}
    {["rascunho", "em_analise", "pausado"].includes(status) && <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Marcar aprovado</Button>}
    {status === "em_analise" && <Button size="sm" variant="ghost" onClick={() => run(setTemplateStatus(id, "rejeitado"))}>Rejeitado</Button>}
    {["rascunho", "rejeitado"].includes(status) && <ConfirmAction danger title="Excluir template?" description="Exclui só daqui; na Meta, exclua pelo Gerenciador." confirmLabel="Excluir" onConfirm={() => run(removeRow("wa_templates", id)).then(() => undefined)} trigger={<Button size="sm" variant="ghost" aria-label="Excluir"><Trash2 /></Button>} />}
    <Dialog open={open} onOpenChange={setOpen}>{open && <DialogContent title="Template aprovado na Meta"><div className="grid gap-3 p-5">
      <p className="text-[13px] text-muted">Só marque como aprovado o que aparece como Aprovado no Gerenciador do WhatsApp, com o mesmo nome, idioma e texto. Com a API configurada, prefira Sincronizar com a Meta.</p>
      <Field label="ID do template na Meta" htmlFor="tpl-meta"><Input id="tpl-meta" value={metaId} onChange={(e) => setMetaId(e.target.value)} /></Field>
      <div className="flex justify-end"><Button disabled={!metaId.trim()} onClick={async () => { const r = await run(setTemplateStatus(id, "aprovado", metaId)); if (r.ok) setOpen(false); }}>Confirmar</Button></div></div></DialogContent>}</Dialog>
  </div>);
}
export function SyncTemplates() {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  return <Button size="sm" variant="outline" loading={busy} onClick={async () => {
    setBusy(true); const r = await fetch("/api/whatsapp/templates", { method: "POST" }); const j = await r.json().catch(() => ({})); setBusy(false);
    if (r.ok) { toast.success(`${j.updated} template(s) atualizado(s). ${j.sem_cadastro?.length ? `Na Meta e não cadastrados aqui: ${j.sem_cadastro.join(", ")}` : ""}`); router.refresh(); } else toast.error(j.error ?? "Falha ao sincronizar.");
  }}><RefreshCw />Sincronizar com a Meta</Button>;
}

const qrFields: WaField[] = [{ name: "shortcut", label: "Atalho", placeholder: "/tamanhos" }, { name: "title", label: "Título" }, { name: "category", label: "Categoria", placeholder: "Trocas, Tamanhos, Pagamento…" },
  { name: "body", label: "Texto", type: "textarea", rows: 4, hint: "Sem preços ou condições que mudam: prefira apontar para a vendedora confirmar." }];
export function NewQuickReply() { return <WaFormButton action="quick" title="Nova resposta rápida" fields={qrFields} trigger={<Button size="sm"><Plus />Nova resposta</Button>} />; }
export function EditQuickReply({ row }: { row: Record<string, unknown> & { id: string } }) { return <WaFormButton action="quick" title="Editar resposta rápida" fields={qrFields} row={row} trigger={<Button size="sm" variant="ghost" aria-label="Editar"><Pencil /></Button>} />; }
const labelFields: WaField[] = [{ name: "name", label: "Nome" }, { name: "color", label: "Cor", type: "select", options: [["neutral", "Neutra"], ["info", "Azul"], ["success", "Verde"], ["warning", "Amarela"], ["danger", "Vermelha"], ["accent", "Destaque"]] }];
export function NewLabel() { return <WaFormButton action="label" title="Nova etiqueta" columns={1} fields={labelFields} trigger={<Button size="sm" variant="outline"><Plus />Nova etiqueta</Button>} />; }
export function RemoveButton({ table, id }: { table: "wa_labels" | "wa_quick_replies"; id: string }) {
  const run = useWaRun();
  return <ConfirmAction danger title="Excluir?" description="Não pode ser desfeito." confirmLabel="Excluir" onConfirm={() => run(removeRow(table, id)).then(() => undefined)} trigger={<Button size="sm" variant="ghost" aria-label="Excluir"><Trash2 /></Button>} />;
}
export function PreviewText({ text }: { text: string }) { return <Textarea aria-label="Prévia" readOnly rows={3} value={text} />; }
