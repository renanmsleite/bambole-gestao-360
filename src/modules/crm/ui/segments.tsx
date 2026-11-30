"use client";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/confirm";
import { AUTO_SEGMENTS, RFM_SEGMENTS } from "@/lib/crm";
import { removeSegment } from "@/modules/crm/actions";
import { CrmFormButton, useCrmRun, type CrmField } from "@/modules/crm/ui/form";
import { SIZES } from "@/modules/crm/ui/fields";

type Opts = { brands: { id: string; name: string }[]; channels: { id: string; name: string }[]; categories: string[] };
const fields = (o: Opts): CrmField[] => [
  { name: "name", label: "Nome do segmento" }, { name: "description", label: "Descrição" },
  { name: "brand_id", label: "Marca", type: "select", allowEmpty: true, options: o.brands.map((b) => [b.id, b.name]) },
  { name: "size", label: "Tamanho", type: "select", allowEmpty: true, options: SIZES.map((s) => [s, s]) },
  { name: "category", label: "Categoria", type: "select", allowEmpty: true, options: o.categories.map((c) => [c, c]) },
  { name: "city", label: "Cidade" }, { name: "channel", label: "Canal preferido", type: "select", allowEmpty: true, options: o.channels.map((c) => [c.name, c.name]) },
  { name: "auto", label: "Dentro do segmento automático", type: "select", allowEmpty: true, options: Object.entries(AUTO_SEGMENTS).map(([k, v]) => [k, v.l]) },
  { name: "rfm", label: "Grupo RFM", type: "select", allowEmpty: true, options: Object.keys(RFM_SEGMENTS).map((k) => [k, k]) },
  { name: "min_spent", label: "Gasto total mínimo (R$)", type: "money" }, { name: "max_spent", label: "Gasto total máximo (R$)", type: "money" },
  { name: "min_orders", label: "Compras (mínimo)", type: "number" }, { name: "max_orders", label: "Compras (máximo)", type: "number" },
  { name: "min_days", label: "Sem comprar há (mín. dias)", type: "number" }, { name: "max_days", label: "Sem comprar há (máx. dias)", type: "number" },
  { name: "consent", label: "Somente quem aceita ofertas", type: "checkbox" },
];
type Seg = { id: string; name: string; description: string | null; rules: unknown };

export function NewSegmentButton({ options }: { options: Opts }) {
  return <CrmFormButton action="segment" title="Novo segmento" fields={fields(options)} defaults={{ consent: true }} trigger={<Button size="sm"><Plus />Novo segmento</Button>} />;
}
export function SegmentActions({ segment, options }: { segment: Seg; options: Opts }) {
  const run = useCrmRun();
  return (
    <div className="flex gap-1">
      <CrmFormButton action="segment" title="Editar segmento" fields={fields(options)} row={{ id: segment.id, name: segment.name, description: segment.description, ...(segment.rules as Record<string, unknown>) }}
        trigger={<Button size="sm" variant="ghost" aria-label="Editar"><Pencil /></Button>} />
      <ConfirmAction danger title="Excluir segmento?" description="As regras são apagadas; os clientes não são afetados." confirmLabel="Excluir"
        onConfirm={() => run(removeSegment(segment.id)).then(() => undefined)} trigger={<Button size="sm" variant="ghost" aria-label="Excluir"><Trash2 /></Button>} />
    </div>
  );
}
