import Link from "next/link";
import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Integrações da Biblioteca" };

export default function LibraryIntegrations() {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Card><CardHeader><CardTitle>Google Drive</CardTitle><Badge variant="outline">preparada, não ativa</Badge></CardHeader>
        <CardContent className="grid gap-2 pt-2 text-[13px]">
          <p>A conexão com o Google Drive fica na <Link href="/configuracoes/integracoes/google_drive" className="underline">Central de integrações</Link> (OAuth com escopo <code>drive.file</code>, que só enxerga a pasta criada pela plataforma). Ela já envia exportações de vendas, produtos e lançamentos para o Drive.</p>
          <p>A sincronização da Biblioteca com o Drive (cópia dos arquivos mantendo as permissões daqui) ainda não está ativa. O banco já guarda o identificador do Drive em cada pasta e arquivo, para essa etapa não exigir migração de dados.</p>
        </CardContent></Card>
      <Card><CardHeader><CardTitle>Como a proteção funciona hoje</CardTitle></CardHeader>
        <CardContent className="grid gap-1 pt-2 text-[12px]">
          <p>• Arquivos ficam no bucket privado <code>library</code> do Supabase. Não existe link público.</p>
          <p>• A política do armazenamento pergunta ao banco, a cada leitura, se a pessoa pode ver aquela versão: pasta restrita (inclusive herdada) e arquivo privado são respeitados no próprio armazenamento, não só na tela.</p>
          <p>• Envio só para quem pode editar o arquivo; exclusão só com permissão de excluir.</p>
          <p>• Downloads e visualizações usam links de 60 segundos e ficam registrados no histórico.</p>
          <p>• Executáveis, scripts e páginas HTML são bloqueados. SVG é aceito, mas só baixado (sem prévia no navegador).</p>
        </CardContent></Card>
    </div>
  );
}
