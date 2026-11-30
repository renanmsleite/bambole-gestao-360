import { NextResponse, type NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildIcs, type IcsItem } from "@/lib/productivity";

export const runtime = "nodejs";

/** Feed iCalendar pessoal (somente leitura) para assinar no Google Calendar. Protegido por token aleatório; só o hash fica no banco. */
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token") ?? "";
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return new NextResponse("Token inválido", { status: 404 });
  const admin = createAdminClient();
  if (!admin) return new NextResponse("Indisponível", { status: 503 });
  const { data, error } = await admin.rpc("agenda_feed", { p_token_hash: createHash("sha256").update(token).digest("hex") });
  if (error || !data) return new NextResponse("Não encontrado", { status: 404 });
  const d = data as { timezone: string; itens: IcsItem[] };
  return new NextResponse(buildIcs(d.itens, d.timezone, "Bambolê - Agenda"), {
    status: 200, headers: { "content-type": "text/calendar; charset=utf-8", "cache-control": "private, max-age=300", "content-disposition": 'inline; filename="bambole-agenda.ics"' } });
}
