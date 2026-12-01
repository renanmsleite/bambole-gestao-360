"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/session";
import { fromDbError, type ActionResult } from "@/lib/actions";

export type EntityType = "financial_entry" | "supplier" | "purchase_order" | "campaign" | "brand_asset" | "influencer_partnership" | "product" | "vip_message" | "task" | "training_lesson";
const entity = z.enum(["financial_entry", "supplier", "purchase_order", "campaign", "brand_asset", "influencer_partnership", "product", "vip_message", "task", "training_lesson"]);

export async function registerAttachmentFor(input: { entity_type: EntityType; entity_id: string; storage_path: string; file_name: string; mime_type: string; size_bytes: number; category: string }): Promise<ActionResult> {
  const s = await getSession();
  const t = entity.parse(input.entity_type);
  if (!input.storage_path.startsWith(`${s.org.id}/${t}/${input.entity_id}/`)) return { ok: false, error: "Caminho de arquivo inválido." };
  const supabase = await createClient();
  const { error } = await supabase.from("attachments").insert({ org_id: s.org.id, entity_type: t, entity_id: input.entity_id,
    storage_path: input.storage_path, file_name: input.file_name.slice(0, 200), mime_type: input.mime_type, size_bytes: input.size_bytes,
    category: input.category.slice(0, 40) });
  if (error) return fromDbError(error);
  revalidatePath("/", "layout");
  return { ok: true, message: "Arquivo anexado." };
}
export async function listAttachmentsFor(entityType: EntityType, entityId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("attachments").select("id, file_name, category, storage_path, created_at, size_bytes")
    .eq("entity_type", entity.parse(entityType)).eq("entity_id", entityId).order("created_at");
  return data ?? [];
}
export async function attachmentSignedUrl(path: string): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.storage.from("attachments").createSignedUrl(path, 120);
  return data?.signedUrl ?? null;
}
export async function removeAttachment(id: string, path: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("attachments").delete({ count: "exact" }).eq("id", id);
  if (error) return fromDbError(error);
  if (!count) return { ok: false, error: "Sem permissão para remover este anexo." };
  await supabase.storage.from("attachments").remove([path]);
  revalidatePath("/", "layout");
  return { ok: true, message: "Anexo removido." };
}
