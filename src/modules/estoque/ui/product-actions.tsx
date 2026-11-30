"use client";
import Link from "next/link";
import { Pencil, Bookmark, Link2, Power, ArrowLeftRight, Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AttachmentsDialog } from "@/modules/financeiro/ui/attachments-dialog";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import * as React from "react";
import { useRouter } from "next/navigation";
import { todayISO } from "@/lib/format";
import { RESERVATION_REASONS } from "@/lib/stock";
import { closeReservation, setProductActive } from "@/modules/estoque/actions";
import { StockFormButton, useStockRun } from "@/modules/estoque/ui/form";
import { productFields } from "@/modules/estoque/ui/fields";

type Opts = { units: { id: string; name: string }[]; brands: { id: string; name: string }[]; suppliers: { id: string; name: string }[]; collections: { id: string; name: string }[]; categories: string[]; subcategories: string[] };

export function ProductActions({ product, options, orgId, perms }: { product: Record<string, unknown> & { id: string; active: boolean }; options: Opts; orgId: string;
  perms: { edit: boolean; create: boolean; costs: boolean } }) {
  const run = useStockRun();
  const router = useRouter();
  const [photos, setPhotos] = React.useState(false);
  const in7 = new Date(Date.parse(todayISO() + "T12:00:00Z") + 3 * 864e5).toISOString().slice(0, 10);
  return (
    <div className="flex flex-wrap gap-2">
      {perms.edit && <StockFormButton action="product" title="Editar produto" fields={productFields(options, perms.costs)} row={product} trigger={<Button size="sm" variant="outline"><Pencil />Editar</Button>} />}
      <Button size="sm" variant="outline" onClick={() => setPhotos(true)}><Camera />Fotos</Button>
      {perms.edit && <Link href={`/estoque/movimentacoes?produto=${product.id}`} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-3 text-[13px] hover:bg-surface-2"><ArrowLeftRight className="size-4" />Movimentar</Link>}
      {perms.create && <StockFormButton action="reservation" title="Reservar peça" defaults={{ product_id: product.id, unit_id: options.units[0]?.id, quantity: "1", reason: "cliente", expires_on: in7 }}
        trigger={<Button size="sm" variant="outline"><Bookmark />Reservar</Button>} fields={[
          { name: "product_id", label: "", type: "hidden" }, { name: "unit_id", label: "Unidade", type: "select", options: options.units.map((u) => [u.id, u.name]) },
          { name: "quantity", label: "Quantidade", type: "number" }, { name: "reason", label: "Motivo", type: "select", options: Object.entries(RESERVATION_REASONS) },
          { name: "expires_on", label: "Válida até", type: "date" }, { name: "notes", label: "Observação (cliente, pedido…)", type: "textarea", rows: 2 }]} />}
      {perms.edit && <StockFormButton action="ref" title="Vincular código externo (ERP / e-commerce)" columns={1} defaults={{ product_id: product.id, source: "erp" }}
        trigger={<Button size="sm" variant="ghost"><Link2 />Código externo</Button>} fields={[
          { name: "product_id", label: "", type: "hidden" }, { name: "source", label: "Sistema", type: "select", options: [["erp", "ERP"], ["ecommerce", "E-commerce"], ["tray", "Tray"], ["outro", "Outro"]] },
          { name: "external_id", label: "Código no sistema" }]} />}
      {perms.edit && <Button size="sm" variant="ghost" onClick={() => run(setProductActive(product.id, !product.active))}><Power />{product.active ? "Inativar" : "Reativar"}</Button>}
      <Dialog open={photos} onOpenChange={(v) => { setPhotos(v); if (!v) router.refresh(); }}>
        {photos && <DialogContent title="Fotos do produto"><div className="p-5"><AttachmentsDialog orgId={orgId} entryId={product.id} canEdit={perms.edit} entityType="product"
          categories={[["foto", "Foto"], ["ficha_tecnica", "Ficha técnica"], ["etiqueta", "Etiqueta"]]} /></div></DialogContent>}
      </Dialog>
    </div>
  );
}

export function ReservationButtons({ id }: { id: string }) {
  const run = useStockRun();
  return <div className="flex gap-1"><Button size="sm" variant="outline" onClick={() => run(closeReservation(id, "convertida"))}>Vendida</Button>
    <Button size="sm" variant="ghost" onClick={() => run(closeReservation(id, "cancelada"))}>Cancelar</Button></div>;
}

export function LevelButton({ productId, unitId, unitName, min, location }: { productId: string; unitId: string; unitName: string; min: number; location: string | null }) {
  return <StockFormButton action="level" title={`Mínimo e localização · ${unitName}`} columns={1} row={{ product_id: productId, unit_id: unitId, min_qty: String(min), location }}
    trigger={<Button size="sm" variant="ghost">Mínimo/local</Button>} fields={[{ name: "product_id", label: "", type: "hidden" }, { name: "unit_id", label: "", type: "hidden" },
      { name: "min_qty", label: "Estoque mínimo (peças)", type: "number" }, { name: "location", label: "Localização", placeholder: "Arara 3, prateleira B" }]} />;
}
