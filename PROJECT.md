# PROJECT.md — Bambolê - Gestão 360°

## Visão

Central única para os proprietários administrarem a Bambolê (moda infantil, do prematuro ao 18/20) com indicadores calculados de dados reais. Objetivo estratégico da empresa: R$ 100 mil/mês → R$ 200 mil → R$ 300 mil, com rentabilidade.

📍 Complexo Terraço – Av. Clotilde Verri, 423, Nova Jaboticabal - Piso Térreo

## Princípios de engenharia

1. **O banco é a fonte da verdade e a barreira de segurança.** Toda autorização é aplicada por Row Level Security e funções SQL. A interface só esconde o que o usuário não pode usar; ela nunca é a proteção.
2. **Nada simulado.** Sem dados demonstrativos no banco de produção e sem botões que fingem funcionar. Módulos ainda não construídos mostram o que já funciona e o que está planejado.
3. **Indicador sem permissão = `null`, nunca zero.** Zero falso leva a decisão errada.
4. **Operações críticas são atômicas no banco** (ex.: `register_sale` grava venda, itens e recebíveis numa transação).
5. **Multiempresa e multiunidade desde o primeiro dia:** toda tabela de negócio tem `org_id` e, quando faz sentido, `unit_id`.
6. **Segredos só no servidor:** `SUPABASE_SERVICE_ROLE_KEY` e `ANTHROPIC_API_KEY` nunca chegam ao navegador.
7. **Auditoria imutável** em todas as tabelas de negócio.

## Arquitetura

```
Navegador ──► Next.js (Vercel)
               ├─ proxy.ts ............ valida sessão (Supabase Auth) em toda requisição
               ├─ Server Components ... leem dados com o token do usuário (RLS ativo)
               ├─ Server Actions ...... validam com Zod e gravam (RLS ativo)
               └─ /api/ai ............. monta contexto via RPC (RLS) e chama a Claude API
                        │
                        ▼
               Supabase
               ├─ PostgreSQL: tabelas + RLS + triggers de auditoria + RPCs
               ├─ Auth: e-mail/senha, convite, redefinição
               └─ Storage: bucket privado "attachments" ({org_id}/…)
```

### Como um módulo novo entra (sem reconstruir nada)

1. Migration nova em `supabase/migrations/` (tabelas com `org_id`/`unit_id`, RLS com `has_perm(org_id, '<modulo>', '<acao>')`, trigger `tg_audit`).
2. Se precisar de funcionalidade nova de permissão, inserir em `permission_catalog` e ajustar `seed_default_permissions`.
3. Entrada já existe em `src/lib/modules.ts` → mudar `status` para `ativo`.
4. Criar `src/app/(app)/<slug>/page.tsx` (rota estática tem precedência sobre o placeholder `[module]`).
5. Server actions em `src/modules/<slug>/actions.ts`, usando `fromZod`/`fromDbError`.
6. Usar `DataTable`, `ConfirmAction`, `EmptyState`, `Field` do design system.
7. Testes em `tests/db` (RLS) e `tests/unit` (regras). Atualizar os documentos.

## Decisões técnicas e alternativas

| Pedido | Decisão | Motivo |
|---|---|---|
| shadcn/ui | Componentes próprios no padrão shadcn (Radix + CVA + Tailwind) | O CLI do shadcn baixa do registro online; os componentes foram escritos no mesmo padrão e são editáveis igual. |
| Fonte | Geist (pacote local) | Não depende de Google Fonts no build; estética alinhada a Linear/Vercel. |
| `middleware.ts` | `proxy.ts` | Convenção do Next.js 16 (middleware foi renomeado). |
| Tipos do Supabase | Tipos manuais nos pontos críticos | Gerar com `npx supabase gen types typescript` após conectar o projeto (recomendado na fase 2). |
| Paginação | Cliente em tabelas pequenas (configurações); cursor no servidor na auditoria | Tabelas grandes (vendas, lançamentos) terão paginação no servidor nos seus módulos. |
| Gráficos | Paleta derivada da marca, saturada | Os pastéis da marca não têm contraste para dados; ver `docs/DESIGN_SYSTEM.md`. |

- **App instalável (PWA) em vez de app de loja:** a ferramenta é interna; o PWA dá ícone, tela cheia e atualização imediata sem custo de loja nem revisão da Apple. O service worker (`public/sw.js`) não guarda páginas nem dados — só a tela sem conexão, ícones e estáticos versionados. Publicação em loja fica para um eventual app voltado às clientes.

## Segurança e LGPD

- RLS habilitado em **todas** as tabelas públicas; funções de autorização `SECURITY DEFINER` com `search_path` fixo.
- `EXECUTE` revogado de `public`/`anon` em todas as funções; liberado apenas para `authenticated` e `service_role`. **Correção da v0.15.0:** até a v0.14.0 esta linha não era verdadeira em produção — o Supabase concede `EXECUTE` ao `anon` por padrão e as revogações eram parciais (175 funções abertas). A migração `20261202002500_hardening.sql` revoga de forma geral e muda os privilégios padrão; o teste `hardening.test.ts` impede regressão.
- Cadastro público fechado por padrão (`ALLOW_PUBLIC_SIGNUP` + `platform_settings.allow_org_creation`); acesso por convite.
- Tokens e credenciais de integrações cifrados com AES-256-GCM; uso da IA registrado só pelo servidor.
- Auditoria independente e checklist de produção: `docs/AUDITORIA.md`, `docs/CHECKLIST_PRODUCAO.md`.
- Regras de governança no banco: só proprietário concede "Proprietário"; empresa nunca fica sem proprietário; ninguém altera o próprio perfil; matriz do proprietário não é editável.
- Clientes: consentimento de marketing com data (`consent_at`), anonimização (`anonymize_customer`) preservando histórico de vendas. **Dados de crianças não são coletados** nesta fase (LGPD art. 14).
- Recuperação de senha com resposta idêntica exista ou não o e-mail (evita enumeração).
- Cabeçalhos de segurança (HSTS, CSP mínima, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy); `robots: noindex`.
- IA: recebe só o resumo que o próprio usuário pode ver; não executa ações; chave no servidor.

## Financeiro: decisões de modelagem

- **Título ≠ pagamento.** O título é a obrigação (competência); o pagamento é o caixa. Isso permite parciais, encargos reais, estorno e os dois regimes do DRE sem duplicar dados.
- **Cálculos no banco.** DRE, fluxo, projeções e endividamento são funções SQL testadas com dados reais (PGlite); a interface só formata.
- **Sem dupla contagem.** Renegociação mantém a despesa original e lança só os juros; dívida separa principal (amortização) de juros; compra de estoque não é CMV.
- **Alertas explicáveis.** Cada alerta mostra o critério; sem dados, não há alerta.

## Compras: decisões de modelagem
- O pedido aprovado é a única origem dos compromissos com fornecedor; o vínculo `purchase_order_id` + índice único evita parcelas duplicadas mesmo com cliques repetidos.
- Aprovação e recebimento são RPCs `security definer` com checagem explícita de permissão, pois tocam financeiro e estoque, que o comprador não edita diretamente.
- Indicadores devolvem `null` com motivo em `indisponivel` em vez de zero, para a tela e a IA não tirarem conclusões de dados ausentes.
- Fornecedor ↔ vendas passa pelas marcas: enquanto produtos não tiverem fornecedor próprio, a marca é a ponte.

## Comercial: decisões de modelagem
- Um único núcleo (`create_sale_core`) cria vendas para registro manual, importação e API; financeiro e estoque acontecem na mesma transação, e as flags `finance_generated`/`stock_applied` impedem estornar o que nunca foi lançado.
- Inserção direta em `sales` foi bloqueada por RLS para que nenhuma tela ou integração pule o financeiro e o estoque.
- Devolução é um registro próprio (não edita a venda original), o que preserva a história e permite medir devoluções por vendedor e período.
- Vale-troca é controlado por saldo da devolução de origem, sem depender de cadastro de cliente.
- Indicadores devolvem `null` com motivo em `indisponivel`; a interface mostra "Indisponível: motivo".

## Marketing: decisões de modelagem
- Aprovação é regra de banco (gatilhos), não só de tela: nenhuma integração futura consegue publicar/enviar sem aprovação.
- `campaigns.status` (usado por Comercial e Central) passa a ser derivado de `stage`, evitando duas fontes de verdade.
- A IA recebe só condições comerciais vigentes; condições encerradas são removidas do contexto no servidor.
- Imagens não são geradas: o estúdio produz briefing; o PNG de headline é renderização de texto no navegador.
- Chamadas à Claude API centralizadas em `src/lib/ai/claude.ts` (chave só no servidor).

## CRM: decisões de modelagem
- Métricas, segmentos, RFM e oportunidades são calculados por função no banco a cada consulta (sem tabelas de cache que envelhecem); o volume de uma loja cabe com folga.
- Consentimento é um livro de registros, não um campo editável: atende ao ônus da prova da LGPD; `marketing_consent` é só um resumo.
- Dados de crianças ficam numa tabela separada, opcional, com consentimento verificado por `check` e sem campos que identifiquem a criança.
- Pós-venda e fidelidade nascem de gatilhos em `sales`, então funcionam para registro manual, importação e futura API sem código duplicado.
- Ativar benefício financeiro é regra de banco: nenhuma tela ou integração ativa pontos, cashback ou cupons sem um proprietário.
- WhatsApp por link (wa.me): zero risco de disparo automático e de bloqueio do número; a API oficial fica para quando houver conta Business aprovada.

## Estoque: decisões de modelagem
- Um único núcleo (`apply_stock`) para todo saldo; a alteração direta não é proibida, mas nunca fica sem rastro (gatilho gera ajuste). Isso preserva compatibilidade com integrações antigas e garante livro = saldo.
- Custo médio ponderado no produto, com o custo de cada movimento gravado: CMV e valor de estoque ficam auditáveis sem recalcular histórico.
- Grade por `model_code` em vez de tabela de modelos: cada variação é um produto (SKU, código de barras, saldo próprio), que é como vendas, compras e ERP enxergam a peça.
- Indicadores calculados por função a cada consulta, sem tabelas de cache; custos só para quem tem `estoque.custos`.
- Desconto nunca é sugerido sem custo e sem custos variáveis conhecidos: a régua é a margem de contribuição mínima compartilhada com o Marketing.
- Identificação na importação por id externo → código de barras → SKU, com `product_external_refs` único por origem: reprocessar não duplica.

## WhatsApp: decisões de modelagem
- **Só a API oficial (Cloud API da Meta).** Não há automação de WhatsApp Web, extensões ou disparadores. Sem credenciais, a central funciona em modo manual: o envio é feito pelo WhatsApp da vendedora via link e registrado.
- **Regras de envio no banco.** Janela de 24h, template aprovado e consentimento de marketing ficam em `wa_can_send`, conferidos de novo em `wa_record_outbound`. Assim, nenhuma tela ou integração futura pula essas regras.
- **Segredos só no servidor.** Token, App Secret e verify token ficam em variáveis de ambiente. O banco guarda só IDs públicos.
- **Webhook seguro.** É a única rota pública: valida a assinatura HMAC e o número antes de gravar, e grava com service role por uma função que usuários não podem chamar.
- **Atendimento é a oportunidade.** O funil fica no atendimento, sem uma segunda entidade duplicando dados. Cada nova conversa depois de encerrada é um novo atendimento, o que mede conversão por atendimento.
- **Campanhas sem atalho.** O público é filtrado por consentimento no banco, a aprovação trava o conteúdo e todo envio é iniciado por uma pessoa.
- **Grupo VIP manual.** Nenhuma suposição sobre API de grupos. O planejamento fica no Marketing e a publicação é manual.

## Produtividade: decisões de modelagem
- **Status como texto com check**, não enum: permite os 7 status sem migração em transação separada.
- **Regras no banco.** Dependências, subtarefas e recorrência ficam em gatilhos, valendo para qualquer tela (Kanban, lista, detalhe).
- **Agenda calculada, não copiada.** `get_agenda` lê as fontes de cada módulo na hora, respeitando permissões; não há tabela de eventos duplicando vencimentos ou campanhas.
- **IA sugere, pessoa decide.** A rota de classificação só grava a sugestão; nada vira tarefa sem confirmação.
- **Notificações honestas.** No app são reais; e-mail e push não aparecem como opção enquanto não houver infraestrutura.
- **Google Calendar em duas etapas.** Agora, feed ICS de leitura com token cujo hash fica no banco; depois, OAuth para escrita.

## Gestão de Pessoas: decisões
- **Dados confidenciais em tabelas separadas** (`employee_private`, `employee_compensation`), em vez de colunas na ficha. O RLS do Postgres funciona por linha, não por coluna; separar é o jeito de a equipe ver o diretório sem ver CPF ou salário.
- **Auditoria sem valores** nessas tabelas e em documentos e avaliações. Os logs de auditoria são lidos por quem administra, e não podem virar um vazamento.
- **Bucket próprio para documentos.** O bucket de anexos geral permite leitura a qualquer membro da empresa. Documentos de RH exigem política por documento (`hr_doc_visible`).
- **Jornada imutável.** Correção é um novo registro com motivo, e anulação mantém o original. A tela não se apresenta como ponto oficial.
- **Gabarito fora do alcance do navegador.** Prova servida sem a resposta e corrigida por função no banco.
- **Comissão congelada no fechamento.** Recálculos posteriores (venda cancelada, devolução tardia) não mudam um mês fechado; para isso é preciso desfazer, e só antes do pagamento.
- **Permissões continuam num só lugar.** A Equipe sugere o perfil por cargo, mas quem concede o acesso é Configurações.

## E-commerce e Biblioteca: decisões
- **Plataforma verificada, não presumida.** A assinatura da página do voudebambole.com.br confirmou a Tray. O cliente segue a documentação oficial: autenticação, paginação de 50 e limite de 180 requisições por minuto, controlado com intervalo mínimo entre chamadas.
- **Tokens fora do alcance do navegador.** Ficam numa tabela com RLS e sem políticas, lida só pelo service role. O retorno do OAuth é validado por estado aleatório (cookie httpOnly e hash no banco, válido por 15 minutos) e pela coincidência entre a loja informada e o endereço da API.
- **Normalização em TypeScript, regra no banco.** O JSON da Tray é convertido por funções puras testadas. Vínculo de itens, grupo de status e baixa ou estorno de estoque ficam numa função SQL idempotente, que usa o mesmo núcleo `apply_stock` das vendas.
- **IA com fatos, não com criatividade técnica.** O prompt proíbe inventar, e uma checagem determinística remove o que escapar. Sem chave da IA, o mesmo fluxo funciona por regras.
- **Fotos convertidas no navegador e conferidas no servidor.** Isso evita o limite de corpo de requisição da Vercel, e o servidor lê as dimensões reais antes de aceitar.
- **Biblioteca com permissão no armazenamento.** O bucket geral de anexos é legível por qualquer membro da empresa; a Biblioteca usa um bucket próprio cuja política pergunta ao banco, versão a versão. A restrição de pasta é herdada (calculada pelo caminho até a raiz), e a privacidade do arquivo é uma camada extra.
- **Histórico pelo banco.** Gatilhos registram as alterações. Downloads e visualizações são registrados pela função que gera o link temporário.

## Espaço dos Sócios: decisões
- **Autorização própria, fora da matriz de permissões.** `has_perm` libera tudo para proprietários e aceita exceções por pessoa; para informações patrimoniais isso é largo demais. `is_partner` exige papel de proprietário **e** autorização explícita, e cada tabela do módulo usa só ela.
- **Movimentações dos sócios ficam fora do resultado.** Podem ser só registradas ou também lançadas no Financeiro (categorias próprias), para baixar o caixa de verdade. O pró-labore é despesa contábil, então o painel mostra o resultado operacional antes e depois dele.
- **Consolidação loja + online calculada no banco** (`partner_period_metrics`), reaproveitando o `dre_period` do Financeiro, para que painel, metas, indicadores e jornada usem a mesma conta.
- **Patrimônio "cadastrado", não valuation.** Soma o que está no sistema; a tela deixa isso explícito.
- **Simuladores como funções puras** (`src/lib/partners/simulators.ts`), testadas; o banco guarda só as premissas.
- **Limitação:** títulos de retirada lançados no Financeiro continuam visíveis para quem tem acesso ao Financeiro (é preciso pagá-los); os totais, o patrimônio e a estratégia ficam só no módulo.

## Inteligência Bambolê: decisões
- **A IA lê dados com a sessão de quem pergunta.** Em vez de um "super contexto" montado com a chave de serviço, cada pacote chama as mesmas funções das telas, e o banco aplica permissões e RLS. Uma vendedora não consegue fazer a IA revelar o financeiro.
- **Alertas e números dos relatórios por regras no banco**, sem IA: são determinísticos, testados, funcionam sem chave e não custam tokens. A IA só comenta.
- **Roteamento por regras** (testado) em vez de uma chamada extra à IA para classificar a pergunta: mais barato e previsível.
- **Uma chamada por reunião do conselho**, com os especialistas encenados no mesmo prompt e saída em JSON validado: custo controlado e resposta sempre nas 9 seções.
- **Minimização antes do envio:** remoção de contatos, documentos, ids e segredos; nomes abreviados; listas cortadas por limite de caracteres.
- **Limitações:** a qualidade depende dos lançamentos (sem vendas, custos e metas a IA responde "não registrado"); o roteamento por palavras-chave pode escolher um especialista menos adequado (dá para escolher manualmente); o custo é estimado pelos preços configurados.

## Central de integrações: decisões
- **Estado e segredo separados:** quem tem a permissão vê o estado; ninguém lê as credenciais (só o servidor, cifradas com AES-256-GCM).
- **"Conectada" só por verificação real**, imposta por gatilho no banco.
- **Eventos de entrada com as permissões de quem autorizou** (`integration_ingest`), em vez de uma conta técnica com acesso total.
- **Por arquivo quando a API não é viável** (Open Finance, EDI das operadoras, ERP desconhecido), com deduplicação forte.
- Análise completa da arquitetura, riscos e próximos passos em `docs/ARQUITETURA.md`.

## Limitações conhecidas (fase 1)

- **Não foi testado contra um projeto Supabase real** neste ambiente: as migrations foram validadas em PostgreSQL real (PGlite) com um *stub* de `auth`/`storage`. Na primeira aplicação no Supabase, rode `npm run test:db` e confira o Advisor de segurança do painel.
- **A chamada à Claude API não foi executada** aqui (sem acesso de rede à API). O código segue o formato oficial da Messages API; valide com a chave real.
- Convites exigem `SUPABASE_SERVICE_ROLE_KEY` e SMTP configurado.
- Recebíveis de cartão ficam pendentes até a baixa manual (conciliação automática é da fase 2).
- Estoque: tabelas prontas; valores na Central aparecem quando o módulo Estoque cadastrar produtos.
- Anexos: bucket e tabela prontos com políticas; a interface de upload entra com os módulos que usam anexos.
- Sem limite de requisições na rota de IA (adicionar antes de abrir para muitos usuários).
- Financeiro: despesas recorrentes não são geradas automaticamente; extrato só em CSV/XLSX (OFX pendente); antecipação de recebíveis é simulada, não registrada; feriados não descontados dos dias úteis; telas autenticadas não foram inspecionadas visualmente neste ambiente (sem Supabase real) — a lógica foi validada por testes de banco e unitários, e a interface por typecheck, lint, build e renderização dos simuladores.
