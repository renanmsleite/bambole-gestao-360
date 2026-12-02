import "server-only";

export type ClaudeContent = string | ({ type: "text"; text: string } | { type: "image"; source: { type: "url"; url: string } })[];
export type ClaudeUsage = { input_tokens: number; output_tokens: number };
export type ClaudeResult = { ok: true; text: string; usage: ClaudeUsage; model: string } | { ok: false; status: number; error: string };
export const DEFAULT_MODEL = "claude-sonnet-5-5";

/** Chamada à Claude API no servidor. A chave nunca vai ao navegador. */
export async function callClaude(opts: { system: string; messages: { role: "user" | "assistant"; content: ClaudeContent }[]; maxTokens?: number; model?: string | null }): Promise<ClaudeResult> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return { ok: false, status: 503, error: "A IA ainda não foi configurada (ANTHROPIC_API_KEY ausente no servidor). Você pode escrever a peça manualmente." };
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: opts.model || process.env.ANTHROPIC_MODEL || DEFAULT_MODEL, max_tokens: opts.maxTokens ?? 2000, system: opts.system, messages: opts.messages }),
      signal: AbortSignal.timeout(90000),
    });
    if (!res.ok) {
      console.error("[ai] claude api", res.status, await res.text().catch(() => ""));
      return { ok: false, status: 502, error: "A IA não respondeu agora. Tente novamente em instantes." };
    }
    const json = (await res.json()) as { content?: { type: string; text?: string }[]; usage?: Partial<ClaudeUsage>; model?: string };
    return { ok: true, text: json.content?.filter((c) => c.type === "text").map((c) => c.text).join("\n").trim() ?? "",
      usage: { input_tokens: json.usage?.input_tokens ?? 0, output_tokens: json.usage?.output_tokens ?? 0 }, model: json.model ?? opts.model ?? process.env.ANTHROPIC_MODEL ?? DEFAULT_MODEL };
  } catch (e) {
    console.error("[ai]", e);
    return { ok: false, status: 504, error: "Tempo de resposta da IA excedido." };
  }
}

/** Extrai o primeiro objeto JSON de uma resposta (a IA às vezes envolve em texto ou ```). */
export function extractJson<T>(text: string): T | null {
  const start = text.indexOf("{"), end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)) as T; } catch { return null; }
}
