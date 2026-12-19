import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { extractApiKey } from "./keys";
import { authenticateApiKey, logUse } from "./server";
import { handleMcpMessage } from "./mcp";
import pkg from "../../../package.json";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, GET, DELETE, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, mcp-protocol-version, mcp-session-id, x-api-key",
};

/** POST /api/mcp (chave no cabeçalho) e /api/mcp/{chave} (para conectores que só aceitam a URL). */
export async function mcpPost(req: NextRequest, keyFromPath: string | null) {
  const started = Date.now();
  const auth = await authenticateApiKey(extractApiKey(req.headers, keyFromPath));
  if (!auth.ok) {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: auth.error } },
      { status: auth.status, headers: { ...CORS, "www-authenticate": "Bearer" } });
  }
  let payload: unknown;
  try { payload = await req.json(); } catch {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON inválido." } }, { status: 400, headers: CORS });
  }
  const batch = Array.isArray(payload);
  const msgs = (batch ? payload : [payload]) as Parameters<typeof handleMcpMessage>[1][];
  const replies = (await Promise.all(msgs.map((m) => handleMcpMessage(auth.caller, m ?? {}, pkg.version)))).filter(Boolean);

  const target = msgs.map((m) => m?.method === "tools/call" ? `tools/call:${String(m.params?.name ?? "")}` : m?.method ?? "?").join(",");
  if (msgs.some((m) => m?.method === "tools/call")) logUse(auth.caller, "mcp", "POST", target, 200, started);

  if (!replies.length) return new NextResponse(null, { status: 202, headers: CORS });
  return NextResponse.json(batch ? replies : replies[0], { headers: CORS });
}

/** Sem fluxo SSE: o servidor responde tudo em JSON. */
export const mcpGet = () => new NextResponse("Use POST (MCP Streamable HTTP, respostas em JSON).", { status: 405, headers: { ...CORS, allow: "POST" } });
export const mcpOptions = () => new NextResponse(null, { status: 204, headers: CORS });
export const mcpDelete = () => new NextResponse(null, { status: 405, headers: CORS });
