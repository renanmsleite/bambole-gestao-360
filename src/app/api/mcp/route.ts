import type { NextRequest } from "next/server";
import { mcpDelete, mcpGet, mcpOptions, mcpPost } from "@/lib/api/mcp-route";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

// Servidor MCP da Bambolê. Chave em Authorization: Bearer bmb_… (Claude Code, n8n, clientes que aceitam cabeçalho).
export const POST = (req: NextRequest) => mcpPost(req, null);
export const GET = mcpGet;
export const OPTIONS = mcpOptions;
export const DELETE = mcpDelete;
