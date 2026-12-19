import type { NextRequest } from "next/server";
import { mcpDelete, mcpGet, mcpOptions, mcpPost } from "@/lib/api/mcp-route";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

// Mesmo servidor MCP, com a chave no endereço: para conectores (claude.ai, ChatGPT) que só pedem a URL.
// Quem tem a URL tem o acesso da chave: trate-a como senha e revogue se vazar.
export async function POST(req: NextRequest, ctx: { params: Promise<{ chave: string }> }) {
  const { chave } = await ctx.params;
  return mcpPost(req, chave);
}
export const GET = mcpGet;
export const OPTIONS = mcpOptions;
export const DELETE = mcpDelete;
