import "server-only";
import { getSession, type SessionContext } from "@/lib/session";

/** Sessão para rotas de API: sem redirecionar, devolve null quando não há login ou empresa. */
export async function apiSession(): Promise<SessionContext | null> {
  try { return await getSession(); } catch { return null; }
}
