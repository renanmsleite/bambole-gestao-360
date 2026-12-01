import type { Metadata } from "next";
import { publicEnv } from "@/lib/env";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Integrações da Biblioteca" };

export default function LibraryIntegrations() {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Card><CardHeader><CardTitle>Google Drive</CardTitle><Badge variant="outline">preparada, não ativa</Badge></CardHeader>
        <CardContent className="grid gap-2 pt-2 text-[13px]">
          <p>O banco já guarda o identificador do Drive em cada pasta e arquivo, para a sincronização futura não exigir migração de dados. Nenhum botão de conexão aparece enquanto a integração não estiver configurada.</p>
          <p className="font-medium">Para ativar:</p>
          <ol className="grid list-decimal gap-1 pl-4 text-[12px]">
            <li>No Google Cloud, crie um projeto, ative a Google Drive API e configure a tela de consentimento OAuth (tipo interno, se a conta for Google Workspace).</li>
            <li>Crie uma credencial OAuth (aplicativo da Web) com o redirecionamento <code className="break-all">{publicEnv.siteUrl.replace(/\/$/, "")}/api/biblioteca/google/callback</code>.</li>
            <li>Use o escopo <code>drive.file</code> (acesso só aos arquivos criados ou abertos pela plataforma), e não acesso total ao Drive.</li>
            <li>Cadastre <code>GOOGLE_CLIENT_ID</code> e <code>GOOGLE_CLIENT_SECRET</code> na Vercel. A implementação do OAuth e da cópia de arquivos (Biblioteca → Drive, mantendo as permissões daqui) é a próxima etapa.</li>
          </ol>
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
