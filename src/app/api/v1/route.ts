import { NextResponse } from "next/server";
import { publicEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

/** Índice público da API (sem dados). */
export function GET() {
  const base = `${publicEnv.siteUrl}/api/v1`;
  return NextResponse.json({
    nome: "Bambolê Gestão 360° — API para IAs",
    autenticacao: "Authorization: Bearer bmb_… (chave gerada em Configurações › IAs e API)",
    rotas: {
      contexto: `GET ${base}/contexto`,
      esquema: `GET ${base}/esquema  e  GET ${base}/esquema/{tabela}`,
      consultar: `GET ${base}/tabelas/{tabela}?coluna=eq.valor&select=...&order=...&limit=...`,
      inserir: `POST ${base}/tabelas/{tabela}`,
      atualizar: `PATCH ${base}/tabelas/{tabela}?id=eq.{uuid}`,
      excluir: `DELETE ${base}/tabelas/{tabela}?id=eq.{uuid}`,
      funcao: `POST ${base}/funcoes/{nome}`,
      openapi: `GET ${base}/openapi.json`,
      mcp: `${publicEnv.siteUrl}/api/mcp`,
    },
  });
}
