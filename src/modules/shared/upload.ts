import { createClient } from "@/lib/supabase/client";
import { registerAttachmentFor, type EntityType } from "./attachments";
import type { ActionResult } from "@/lib/actions";

/** Envia o arquivo ao armazenamento privado e registra o anexo (roda no navegador). */
export async function uploadAttachment(orgId: string, entityType: EntityType, entityId: string, file: File, category: string): Promise<ActionResult> {
  const safe = file.name.normalize("NFD").replace(/[^\w.-]+/g, "_").slice(-80);
  const path = `${orgId}/${entityType}/${entityId}/${crypto.randomUUID()}-${safe}`;
  const { error } = await createClient().storage.from("attachments").upload(path, file, { contentType: file.type || "application/octet-stream" });
  if (error) return { ok: false, error: "Falha no envio do arquivo." };
  return registerAttachmentFor({ entity_type: entityType, entity_id: entityId, storage_path: path, file_name: file.name, mime_type: file.type || "application/octet-stream", size_bytes: file.size, category });
}
