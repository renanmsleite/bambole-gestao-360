// Tentativas controladas: novas tentativas imediatas só para falhas transitórias, e reagendamento progressivo da conexão.

export class HttpError extends Error {
  constructor(public status: number, message: string, public retryAfterMs: number | null = null, public body?: unknown) { super(message); }
}

/** 408, 425, 429 e 5xx (e falhas de rede) merecem nova tentativa; 4xx de credencial ou dados, não. */
export const isTransient = (status: number) => status === 408 || status === 425 || status === 429 || status >= 500;

export function parseRetryAfter(v: string | null, now = Date.now()): number | null {
  if (!v) return null;
  const s = Number(v);
  if (Number.isFinite(s)) return Math.max(0, s * 1000);
  const d = Date.parse(v);
  return Number.isFinite(d) ? Math.max(0, d - now) : null;
}

/** Espera exponencial com teto (1s, 2s, 4s… até 30s), respeitando Retry-After quando informado. */
export const backoffMs = (attempt: number, retryAfterMs: number | null = null) => Math.min(30000, retryAfterMs ?? 1000 * 2 ** Math.max(0, attempt - 1));

export async function withRetry<T>(fn: (attempt: number) => Promise<T>, opts: { attempts?: number; sleep?: (ms: number) => Promise<void> } = {}): Promise<T> {
  const attempts = opts.attempts ?? 3, sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  let last: unknown;
  for (let i = 1; i <= attempts; i++) {
    try { return await fn(i); } catch (e) {
      last = e;
      const transient = e instanceof HttpError ? isTransient(e.status) : e instanceof TypeError || (e instanceof Error && /timeout|aborted|ECONNRESET|fetch failed/i.test(e.message));
      if (!transient || i === attempts) throw e;
      await sleep(backoffMs(i, e instanceof HttpError ? e.retryAfterMs : null));
    }
  }
  throw last;
}

/** Reagendamento após falhas consecutivas da sincronização automática: 15 min, 1 h, 6 h, 24 h; depois para e exige ação manual. */
export const RETRY_SCHEDULE_MIN = [15, 60, 360, 1440];
export function nextRetryAt(consecutiveFailures: number, now = new Date()): Date | null {
  const m = RETRY_SCHEDULE_MIN[consecutiveFailures - 1];
  return m === undefined ? null : new Date(now.getTime() + m * 60000);
}
