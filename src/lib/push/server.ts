import "server-only";
import webpush from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptSecret, encryptionKey, encryptSecret } from "@/lib/integrations/crypto";
import { billAlertText, isPushEndpoint, type BillAlert } from "@/lib/finance/alerts";
import { publicEnv } from "@/lib/env";

/** Par de chaves dos avisos: criado uma única vez e guardado no banco, com a privada cifrada. */
async function keys(admin: SupabaseClient) {
  const enc = encryptionKey();
  if (!enc) throw new Error("INTEGRATIONS_ENCRYPTION_KEY ausente");
  const read = async () => {
    const { data, error } = await admin.from("push_keys").select("public_key, private_key").maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  };
  let row = await read();
  if (!row) {
    const k = webpush.generateVAPIDKeys();
    // Se outra requisição criou antes, a dela prevalece
    await admin.from("push_keys").upsert({ id: true, public_key: k.publicKey, private_key: encryptSecret(k.privateKey, enc) }, { onConflict: "id", ignoreDuplicates: true });
    row = await read();
  }
  if (!row) throw new Error("Chaves de aviso indisponíveis");
  return { publicKey: row.public_key as string, privateKey: decryptSecret(row.private_key as string, enc) };
}
export const pushPublicKey = async (admin: SupabaseClient) => (await keys(admin)).publicKey;

export interface PushMessage { title: string; body: string; url: string }
/** Envia para todos os aparelhos das pessoas; aparelhos que cancelaram o aviso saem da lista. */
export async function sendPush(admin: SupabaseClient, users: string[], messageOf: (user: string) => PushMessage) {
  const { data, error } = await admin.from("push_subscriptions").select("id, user_id, endpoint, p256dh, auth").in("user_id", users);
  if (error) throw new Error(error.message);
  const subs = (data ?? []).filter((s) => isPushEndpoint(s.endpoint));
  if (!subs.length) return { sent: 0, failed: 0 };
  const k = await keys(admin), site = publicEnv.siteUrl;
  const subject = site.startsWith("https://") ? site : "https://bambole-gestao-360.vercel.app";
  const results = await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(messageOf(s.user_id)),
        { vapidDetails: { subject, ...k }, TTL: 12 * 3600, urgency: "high", timeout: 15_000 });
      return true;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await admin.from("push_subscriptions").delete().eq("id", s.id);
      else console.error("[push]", code ?? (e instanceof Error ? e.message : "erro"));
      return false;
    }
  }));
  const sent = results.filter(Boolean).length;
  return { sent, failed: results.length - sent };
}

/** Aviso diário das contas: sino do app + celular. Repetir no mesmo dia não duplica. */
export async function sendBillAlerts(admin: SupabaseClient) {
  const { data, error } = await admin.rpc("claim_bill_alerts");
  if (error) throw new Error(error.message);
  const rows = ((data ?? []) as (BillAlert & { org_id: string; user_id: string })[]).map((r) => ({ ...r, overdue_sum: Number(r.overdue_sum), today_sum: Number(r.today_sum), soon_sum: Number(r.soon_sum) }));
  if (!rows.length) return { people: 0, sent: 0, failed: 0 };
  const ins = await admin.from("notifications").insert(rows.map((r) => ({ org_id: r.org_id, user_id: r.user_id, ...billAlertText(r), link: "/" })));
  if (ins.error) console.error("[avisos]", ins.error.message);
  let sent = 0, failed = 0;
  for (const r of rows) {
    const x = await sendPush(admin, [r.user_id], () => ({ ...billAlertText(r), url: "/" }));
    sent += x.sent; failed += x.failed;
  }
  return { people: rows.length, sent, failed };
}
