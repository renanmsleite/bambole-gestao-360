"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Download, FileUp, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { createClient } from "@/lib/supabase/client";
import { ENTRY_KIND, DOC_CATEGORY, ALWAYS_CONFIDENTIAL } from "@/lib/people";
import type { ActionResult } from "@/lib/actions";
import * as A from "@/modules/equipe/actions";
import { AttachmentsDialog } from "@/modules/financeiro/ui/attachments-dialog";

function useRun() {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const run = async <T,>(p: () => Promise<ActionResult<T>>) => {
    setBusy(true); const r = await p(); setBusy(false);
    if (r.ok) { if (r.message) toast.success(r.message); router.refresh(); } else toast.error(r.error);
    return r;
  };
  return { run, busy };
}

const SIMPLE = { importMembers: A.importMembers, suggestedTracks: A.createSuggestedTracks, suggestedChecklists: A.createSuggestedChecklists } as const;
export function SimpleAction({ action, label, variant = "outline" }: { action: keyof typeof SIMPLE; label: string; variant?: "outline" | "default" }) {
  const { run, busy } = useRun();
  return <Button size="sm" variant={variant} loading={busy} onClick={() => run(SIMPLE[action])}>{label}</Button>;
}

const DELETE = { jobRole: A.deleteJobRole, shift: A.deleteShift, goal: A.deleteGoal, track: A.deleteTrack, lesson: A.deleteLesson, review: A.deleteReview,
  announcement: A.deleteAnnouncement, checklistTemplate: A.deleteChecklistTemplate } as const;
export function DeleteButton({ kind, id, label = "Excluir", what }: { kind: keyof typeof DELETE; id: string; label?: string; what: string }) {
  const { run } = useRun();
  return <ConfirmAction danger title={`Excluir ${what}?`} description="Esta ação não pode ser desfeita." confirmLabel="Excluir"
    trigger={<Button size="sm" variant="ghost" aria-label={label}><Trash2 className="size-4" /></Button>} onConfirm={async () => { await run(() => DELETE[kind](id)); }} />;
}

export function CopyWeekButton({ monday }: { monday: string }) {
  const { run, busy } = useRun();
  return <Button size="sm" variant="outline" loading={busy} onClick={() => run(() => A.copyPreviousWeek(monday))}>Copiar semana anterior</Button>;
}

export function ClockButtons({ next }: { next: string[] }) {
  const { run, busy } = useRun();
  return <div className="flex flex-wrap gap-2">{next.map((k) => <Button key={k} loading={busy} variant={k === "entrada" || k === "fim_intervalo" ? "default" : "outline"} onClick={() => run(() => A.clock(k))}>Registrar {ENTRY_KIND[k]?.toLowerCase()}</Button>)}</div>;
}

export function VoidEntryButton({ id }: { id: string }) {
  const { run, busy } = useRun();
  const [open, setOpen] = React.useState(false), [reason, setReason] = React.useState("");
  return (<>
    <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>Anular</Button>
    <Dialog open={open} onOpenChange={setOpen}>{open && <DialogContent title="Anular registro" description="O registro continua no histórico, marcado como anulado, com o seu nome e o motivo.">
      <div className="grid gap-3 p-5"><Field label="Motivo" htmlFor="void-r"><Textarea id="void-r" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} /></Field>
        <div className="flex justify-end"><Button loading={busy} onClick={async () => { const r = await run(() => A.voidEntry(id, reason)); if (r.ok) setOpen(false); }}>Anular</Button></div></div>
    </DialogContent>}</Dialog>
  </>);
}

export function TimeOffDecision({ id, canDecide, canCancel }: { id: string; canDecide: boolean; canCancel: boolean }) {
  const { run, busy } = useRun();
  const [note, setNote] = React.useState("");
  return (
    <div className="flex flex-wrap items-center gap-2">
      {canDecide && <>
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Observação (opcional)" className="h-8 w-48 text-[12px]" aria-label="Observação" />
        <Button size="sm" loading={busy} onClick={() => run(() => A.decideTimeOff(id, "aprovado", note))}>Aprovar</Button>
        <Button size="sm" variant="outline" loading={busy} onClick={() => run(() => A.decideTimeOff(id, "recusado", note))}>Recusar</Button>
      </>}
      {canCancel && <Button size="sm" variant="ghost" loading={busy} onClick={() => run(() => A.decideTimeOff(id, "cancelado"))}>Cancelar pedido</Button>}
    </div>
  );
}

export function CloseCommissionButton({ sellerId, month, name, total, canFinance, defaultDue }: { sellerId: string; month: string; name: string; total: string; canFinance: boolean; defaultDue: string }) {
  const { run, busy } = useRun();
  const [open, setOpen] = React.useState(false), [payable, setPayable] = React.useState(canFinance), [due, setDue] = React.useState(defaultDue);
  return (<>
    <Button size="sm" onClick={() => setOpen(true)}>Fechar</Button>
    <Dialog open={open} onOpenChange={setOpen}>{open && <DialogContent title={`Fechar comissão de ${name}`} description={`Total ${total}. O fechamento congela os valores do mês.`}>
      <div className="grid gap-3 p-5 text-sm">
        <label className="flex items-start gap-2"><Switch checked={payable} disabled={!canFinance} onCheckedChange={setPayable} aria-label="Gerar conta a pagar" />
          <span>Gerar conta a pagar no Financeiro (categoria Comissões de vendas){!canFinance && <span className="block text-[12px] text-muted">Exige permissão de criar no Financeiro.</span>}</span></label>
        {payable && <Field label="Vencimento" htmlFor="cc-due"><Input id="cc-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>}
        <div className="flex justify-end"><Button loading={busy} onClick={async () => { const r = await run(() => A.closeCommission(sellerId, month, payable ? due : null)); if (r.ok) setOpen(false); }}>Confirmar fechamento</Button></div>
      </div>
    </DialogContent>}</Dialog>
  </>);
}
export function ReopenCommissionButton({ id }: { id: string }) {
  const { run } = useRun();
  return <ConfirmAction title="Desfazer fechamento?" description="A conta a pagar gerada (se ainda não paga) será excluída e os valores voltam a ser calculados." confirmLabel="Desfazer"
    trigger={<Button size="sm" variant="ghost">Desfazer</Button>} onConfirm={async () => { await run(() => A.reopenCommission(id)); }} />;
}

export function LessonDoneToggle({ lessonId, done }: { lessonId: string; done: boolean }) {
  const { run, busy } = useRun();
  return <Button size="sm" variant={done ? "outline" : "default"} loading={busy} onClick={() => run(() => A.toggleLessonDone(lessonId, !done))}>
    {done ? <><Check className="size-4" /> Concluída</> : "Marcar como concluída"}</Button>;
}

export function AssessmentTaker({ assessment, last }: { assessment: { id: string; title: string; pass_pct: number; questions: { q: string; options: string[] }[] }; last: { score_pct: number; passed: boolean } | null }) {
  const [answers, setAnswers] = React.useState<(number | null)[]>(() => assessment.questions.map(() => null));
  const [result, setResult] = React.useState<{ score_pct: number; passed: boolean; acertos: number; total: number; erradas: number[] } | null>(null);
  const { run, busy } = useRun();
  return (
    <div className="grid gap-4">
      <p className="text-[13px] text-muted">Aprovação com {assessment.pass_pct}% de acertos. A correção é feita no servidor; o gabarito não fica no seu navegador.
        {last && <> Última tentativa: <b>{last.score_pct}%</b> ({last.passed ? "aprovada" : "não aprovada"}).</>}</p>
      {assessment.questions.map((q, i) => (
        <fieldset key={i} className={`rounded-md border p-3 ${result?.erradas.includes(i + 1) ? "border-danger/50" : "border-border"}`}>
          <legend className="px-1 text-[13px] font-medium">{i + 1}. {q.q}</legend>
          <div className="grid gap-1.5">{q.options.map((o, j) => (
            <label key={j} className="flex items-center gap-2 text-[13px]"><input type="radio" name={`q${i}`} checked={answers[i] === j} onChange={() => setAnswers(answers.map((a, k) => (k === i ? j : a)))} />{o}</label>))}</div>
        </fieldset>))}
      {result && <p role="status" className={`rounded-md px-3 py-2 text-[13px] ${result.passed ? "bg-success/10 text-success" : "bg-warning/10 text-warning"}`}>
        {result.acertos} de {result.total} ({result.score_pct}%) — {result.passed ? "aprovada!" : "ainda não atingiu a nota. Revise as aulas e tente de novo."}
        {result.erradas.length > 0 && ` Questões a revisar: ${result.erradas.join(", ")}.`}</p>}
      <div><Button loading={busy} disabled={answers.some((a) => a === null)} onClick={async () => {
        const r = await run(() => A.submitAssessment(assessment.id, answers as number[])); if (r.ok && r.data) setResult(r.data);
      }}>Enviar respostas</Button></div>
    </div>
  );
}

export function AckReview({ id }: { id: string }) {
  const { run, busy } = useRun();
  const [c, setC] = React.useState("");
  return <div className="grid gap-2"><Textarea value={c} onChange={(e) => setC(e.target.value)} rows={2} placeholder="Comentário (opcional)" aria-label="Comentário" />
    <div><Button size="sm" loading={busy} onClick={() => run(() => A.ackReview(id, c))}>Registrar ciência</Button></div></div>;
}

export function AnnouncementRead({ id, requiresAck, read, acked }: { id: string; requiresAck: boolean; read: boolean; acked: boolean }) {
  const { run, busy } = useRun();
  if (requiresAck) return acked ? <span className="text-[12px] text-success">Ciência registrada</span>
    : <Button size="sm" loading={busy} onClick={() => run(() => A.markAnnouncement(id, true))}>Li e estou ciente</Button>;
  return read ? <span className="text-[12px] text-muted">Lido</span> : <Button size="sm" variant="outline" loading={busy} onClick={() => run(() => A.markAnnouncement(id, false))}>Marcar como lido</Button>;
}

export function StartChecklist({ templateId, people, label = "Iniciar agora" }: { templateId: string; people: { id: string; name: string }[]; label?: string }) {
  const { run, busy } = useRun();
  const router = useRouter();
  const [open, setOpen] = React.useState(false), [who, setWho] = React.useState("");
  return (<>
    <Button size="sm" variant="outline" onClick={() => setOpen(true)}>{label}</Button>
    <Dialog open={open} onOpenChange={setOpen}>{open && <DialogContent title="Iniciar checklist">
      <div className="grid gap-3 p-5"><Field label="Responsável" htmlFor="sc-who"><NativeSelect id="sc-who" value={who} onChange={(e) => setWho(e.target.value)}>
        <option value="">Padrão do modelo</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</NativeSelect></Field>
        <div className="flex justify-end"><Button loading={busy} onClick={async () => { const r = await run(() => A.startChecklist(templateId, who || null)); if (r.ok && r.data) { setOpen(false); router.push(`/equipe/checklists/${r.data.id}`); } }}>Iniciar</Button></div></div>
    </DialogContent>}</Dialog>
  </>);
}

export function RunItem({ id, text, required, done, doneBy, note, canRun, locked }: { id: string; text: string; required: boolean; done: boolean; doneBy: string | null; note: string | null; canRun: boolean; locked: boolean }) {
  const { run, busy } = useRun();
  const [n, setN] = React.useState(note ?? "");
  return (
    <li className="flex items-start gap-3 py-2 text-[13px]">
      <input type="checkbox" className="mt-0.5 size-4" checked={done} disabled={!canRun || locked || busy} aria-label={text} onChange={(e) => run(() => A.toggleRunItem(id, e.target.checked))} />
      <div className="flex-1"><span className={done ? "text-muted line-through" : ""}>{text}</span>{!required && <span className="ml-1 text-[11px] text-muted">(opcional)</span>}
        {doneBy && <span className="block text-[11px] text-muted">{doneBy}</span>}
        {canRun && !locked ? <Input value={n} onChange={(e) => setN(e.target.value)} onBlur={() => { if (n !== (note ?? "")) run(() => A.toggleRunItem(id, done, n)); }} placeholder="Observação" className="mt-1 h-7 text-[12px]" aria-label="Observação do item" />
          : note && <span className="block text-[12px] text-muted">Obs.: {note}</span>}</div>
    </li>
  );
}

export function RunStatus({ id, status, canRun, canReopen }: { id: string; status: string; canRun: boolean; canReopen: boolean }) {
  const { run, busy } = useRun();
  const [open, setOpen] = React.useState(false), [why, setWhy] = React.useState("");
  if (status === "concluido" || status === "nao_realizado") return canReopen ? <Button size="sm" variant="outline" loading={busy} onClick={() => run(() => A.setRunStatus(id, "em_andamento"))}>Reabrir</Button> : null;
  if (!canRun) return null;
  return (<div className="flex gap-2">
    <Button size="sm" loading={busy} onClick={() => run(() => A.setRunStatus(id, "concluido"))}>Concluir checklist</Button>
    <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>Não foi possível realizar</Button>
    <Dialog open={open} onOpenChange={setOpen}>{open && <DialogContent title="Registrar como não realizado">
      <div className="grid gap-3 p-5"><Field label="Motivo" htmlFor="rn-why"><Textarea id="rn-why" rows={3} value={why} onChange={(e) => setWhy(e.target.value)} /></Field>
        <div className="flex justify-end"><Button loading={busy} onClick={async () => { const r = await run(() => A.setRunStatus(id, "nao_realizado", why)); if (r.ok) setOpen(false); }}>Registrar</Button></div></div>
    </DialogContent>}</Dialog>
  </div>);
}

export function ReassignRun({ id, assigned, people }: { id: string; assigned: string | null; people: { id: string; name: string }[] }) {
  const { run, busy } = useRun();
  return <NativeSelect aria-label="Responsável" className="h-8 w-48 text-[12px]" disabled={busy} value={assigned ?? ""} onChange={(e) => run(() => A.reassignRun(id, e.target.value || null))}>
    <option value="">Sem responsável</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</NativeSelect>;
}

export function DocumentUpload({ orgId, employeeId, canConfidential }: { orgId: string; employeeId: string; canConfidential: boolean }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false), [busy, setBusy] = React.useState(false);
  const [cat, setCat] = React.useState("contrato"), [conf, setConf] = React.useState(canConfidential), [vis, setVis] = React.useState(true);
  const forced = ALWAYS_CONFIDENTIAL.includes(cat);
  const cats = Object.entries(DOC_CATEGORY).filter(([k]) => canConfidential || !ALWAYS_CONFIDENTIAL.includes(k));
  return (<>
    <Button size="sm" variant="outline" onClick={() => setOpen(true)}><FileUp className="size-4" /> Anexar documento</Button>
    <Dialog open={open} onOpenChange={setOpen}>{open && <DialogContent title="Anexar documento" description="Armazenado em área privada; o acesso é conferido documento a documento.">
      <form className="grid gap-3 p-5" onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget); const file = fd.get("file") as File | null;
        if (!file || !file.size) { toast.error("Escolha o arquivo."); return; }
        if (file.size > 15 * 1024 * 1024) { toast.error("Arquivo acima de 15 MB."); return; }
        setBusy(true);
        const safe = file.name.normalize("NFD").replace(/[^\w.-]+/g, "_").slice(-80);
        const path = `${orgId}/${employeeId}/${crypto.randomUUID()}-${safe}`;
        const up = await createClient().storage.from("hr-documents").upload(path, file, { contentType: file.type || undefined });
        if (up.error) { setBusy(false); toast.error("Falha no envio: " + up.error.message); return; }
        const r = await A.registerDocument({ employee_id: employeeId, category: cat as "contrato", title: String(fd.get("title") || file.name).slice(0, 160), storage_path: path, file_name: file.name.slice(0, 200),
          mime_type: file.type || undefined, size_bytes: file.size, confidential: forced || (canConfidential && conf), visible_to_employee: vis, expires_on: String(fd.get("expires_on") ?? "") });
        setBusy(false);
        if (r.ok) { toast.success(r.message); setOpen(false); router.refresh(); } else toast.error(r.error);
      }}>
        <Field label="Arquivo (até 15 MB)" htmlFor="doc-f"><Input id="doc-f" name="file" type="file" /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Categoria" htmlFor="doc-c"><NativeSelect id="doc-c" value={cat} onChange={(e) => setCat(e.target.value)}>{cats.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></Field>
          <Field label="Validade (opcional)" htmlFor="doc-e"><Input id="doc-e" name="expires_on" type="date" /></Field>
        </div>
        <Field label="Título" htmlFor="doc-t"><Input id="doc-t" name="title" placeholder="Ex.: Contrato de trabalho" /></Field>
        <label className="flex items-start gap-2 text-sm"><Switch checked={forced || conf} disabled={forced || !canConfidential} onCheckedChange={setConf} aria-label="Confidencial" />
          <span>Confidencial<span className="block text-[12px] text-muted">{forced ? "Esta categoria é sempre confidencial." : "Confidencial: só quem tem Dados pessoais e documentos (e o titular, se liberado). Não confidencial: também a gestão da equipe."}</span></span></label>
        <label className="flex items-start gap-2 text-sm"><Switch checked={vis} onCheckedChange={setVis} aria-label="Visível ao colaborador" /><span>O colaborador pode ver este documento na ficha dele</span></label>
        <div className="flex justify-end"><Button type="submit" loading={busy}>Enviar</Button></div>
      </form>
    </DialogContent>}</Dialog>
  </>);
}

export function DocumentLink({ path, label }: { path: string; label: string }) {
  const [busy, setBusy] = React.useState(false);
  return <Button size="sm" variant="ghost" loading={busy} aria-label={`Abrir ${label}`} onClick={async () => {
    setBusy(true); const url = await A.documentUrl(path); setBusy(false);
    if (url) window.open(url, "_blank", "noopener"); else toast.error("Sem acesso a este documento.");
  }}><Download className="size-4" /></Button>;
}
export function DeleteDocument({ id, path }: { id: string; path: string }) {
  const { run } = useRun();
  return <ConfirmAction danger title="Excluir documento?" description="O arquivo será apagado do armazenamento." confirmLabel="Excluir"
    trigger={<Button size="sm" variant="ghost" aria-label="Excluir documento"><Trash2 className="size-4" /></Button>} onConfirm={async () => { await run(() => A.deleteDocument(id, path)); }} />;
}

export function LessonFiles({ orgId, lessonId, canEdit }: { orgId: string; lessonId: string; canEdit: boolean }) {
  const [open, setOpen] = React.useState(false);
  return (<>
    <Button size="sm" variant="outline" onClick={() => setOpen(true)}>{canEdit ? "Arquivos da aula" : "Abrir material"}</Button>
    <Dialog open={open} onOpenChange={setOpen}>{open && <DialogContent title="Material da aula"><div className="p-5">
      <AttachmentsDialog orgId={orgId} entryId={lessonId} canEdit={canEdit} entityType="training_lesson" categories={[["material", "Material"], ["apresentacao", "Apresentação"], ["outro", "Outro"]]} extraTypes={["application/vnd.openxmlformats-officedocument.presentationml.presentation", "video/mp4"]} maxMb={20} />
    </div></DialogContent>}</Dialog>
  </>);
}
