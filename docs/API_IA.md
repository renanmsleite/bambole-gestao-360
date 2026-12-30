# IAs e API — conectar Claude, ChatGPT, Muse e n8n ao Gestão 360

Fica em **Configurações › IAs e API** e exige a permissão `integracoes` (proprietários e administradores).

## Como funciona

- Cada IA ou automação recebe **uma chave própria** (`bmb_…`). Ela aparece **uma única vez** ao ser criada.
- A chave tem **permissões por módulo** (ver, criar, editar, excluir, exportar), marcadas por quem cria. Ninguém concede mais do que tem.
- Por trás, cada chave é um **usuário de integração** (invisível nas listas de pessoas) com essas permissões. Toda chamada passa pelo **RLS e pelas funções do banco**, exatamente como se uma pessoa com essas permissões estivesse usando o sistema. Nada roda com a chave de serviço.
- O que a IA altera fica na **Auditoria** com o nome "IA · {nome da chave}". A tela de chaves mostra o último uso e as últimas chamadas.
- **Nunca ficam ao alcance das IAs:** Usuários e permissões e a Central de integrações (para que uma IA não crie outras chaves nem aumente o próprio acesso). O Espaço dos Sócios segue a regra própria dos sócios.
- **Revogar** corta o acesso na hora.

## Pré-requisitos (uma vez)

1. Rodar `supabase/migrations/20261219003000_api_keys.sql`.
2. Ter na Vercel `SUPABASE_SERVICE_ROLE_KEY` e `INTEGRATIONS_ENCRYPTION_KEY` (as mesmas das integrações) e `NEXT_PUBLIC_SITE_URL` com o domínio final.
3. No Supabase, o login por **e-mail e senha** precisa estar ativo (é o mesmo da tela de login). Pode manter "Allow new users to sign up" desligado: os usuários de integração são criados pelo servidor.

## Conectar cada IA

| IA | Como | Endereço |
|---|---|---|
| **Claude** (claude.ai, apps) | Configurações › Conectores › Adicionar conector personalizado. OAuth em branco. | `https://SEU-DOMINIO/api/mcp/{chave}` |
| **Claude Code** | `claude mcp add --transport http bambole https://SEU-DOMINIO/api/mcp --header "Authorization: Bearer {chave}"` | |
| **ChatGPT** (conector) | Configurações › Apps e conectores › Avançado › modo desenvolvedor › Criar. Autenticação: Nenhuma. | `https://SEU-DOMINIO/api/mcp/{chave}` |
| **ChatGPT** (GPT personalizado) | Ações › Importar de URL. Autenticação: Chave de API › Bearer. | `https://SEU-DOMINIO/api/v1/openapi.json` |
| **Muse** e outras | MCP, se aceitar; senão REST com `Authorization: Bearer {chave}`. | MCP: `/api/mcp` · REST: `/api/v1` |
| **n8n** | Agentes: nó *MCP Client Tool* (Bearer). Fluxos: nó *HTTP Request* com o cabeçalho. | `/api/mcp` ou `/api/v1` |

> A URL com a chave dá o acesso da chave a quem a tiver: trate-a como senha. Se vazar, revogue e crie outra.

## Ferramentas do conector (MCP)

| Ferramenta | O que faz |
|---|---|
| `contexto` | Empresa (org_id), unidades, data/hora e permissões da chave. A IA deve chamar primeiro. |
| `listar_tabelas` / `descrever_tabela` | Mapa do banco por módulo e colunas de cada tabela (tipos, obrigatórias, valores aceitos). |
| `consultar` | Lê registros com filtros, colunas, ordem e paginação. Devolve o total. |
| `inserir` | Cria registros (preenche `org_id` sozinho). Até 500 por vez. |
| `atualizar` / `excluir` | Altera ou exclui o que atender aos filtros (filtros obrigatórios). |
| `listar_funcoes` / `executar_funcao` | Funções do banco: DRE, relatórios, importações, cálculos. |

## API REST

Cabeçalho: `Authorization: Bearer bmb_…` (ou `X-API-Key`).

```
GET    /api/v1/contexto
GET    /api/v1/esquema                 tabelas por módulo e funções
GET    /api/v1/esquema/{tabela}        colunas
GET    /api/v1/tabelas/{tabela}?status=eq.aberta&select=id,name&order=created_at.desc&limit=50
POST   /api/v1/tabelas/{tabela}        corpo: objeto ou lista (inclua org_id)
PATCH  /api/v1/tabelas/{tabela}?id=eq.{uuid}
DELETE /api/v1/tabelas/{tabela}?id=eq.{uuid}
POST   /api/v1/funcoes/{nome}          corpo: argumentos, ex.: {"p_org": "…"}
GET    /api/v1/openapi.json            especificação (pública)
```

Filtros seguem o [PostgREST](https://docs.postgrest.org/en/stable/references/api/tables_views.html): `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `like`, `ilike`, `in.(a,b)`, `is.null`, `or=(…)`. Para clientes que só mandam parâmetros declarados, use `?filtros={"coluna":"eq.valor"}`. O total vem em `Content-Range` com `Prefer: count=exact`.

Exemplo:

```bash
curl -H "Authorization: Bearer $CHAVE" "https://SEU-DOMINIO/api/v1/tabelas/sales?select=id,total,sold_at&sold_at=gte.2026-12-01&order=sold_at.desc"
```

## Limites e observações

- Até 1.000 linhas por consulta (limite do Supabase) e 2 MB por corpo.
- Respostas muito grandes no conector são cortadas em ~200 mil caracteres: peça colunas e filtros.
- O servidor guarda a sessão do usuário de integração cifrada e a renova sozinho; a primeira chamada após um tempo parado pode levar um segundo a mais.
- Os dados enviados a uma IA saem do sistema e seguem as regras dessa empresa (Anthropic, OpenAI etc.). Dê a cada IA só os módulos de que ela precisa.

## Financeiro da loja: lançar e lembrar pagamentos

| Para | Função | Argumentos |
|---|---|---|
| Lembrar pagamentos | `contas_a_vencer` | `{"p_org": "…", "p_dias": 7}`: vencidas, de hoje e dos próximos dias, com linha digitável e se há boleto anexado |
| Lançar conta ou boleto | `create_financial_entries` | `{"p": {"org_id": "…", "kind": "pagar", "description": "…", "amount": 300, "installments": 3, "first_due_date": "2027-01-10", "category_id": "…", "supplier_id": "…", "barcode": "…"}}` (`amount` é o total) |
| Lançar conta já paga | `create_financial_entries` | os mesmos campos com 1 parcela, `"paid": true, "paid_at": "2026-12-10"` |
| Dar baixa | `register_payment` | `{"p_entry": "…", "p_paid_at": "2027-01-10", "p_amount": 100}` |
| Vendas do dia | `save_daily_sales` | `{"p_org": "…", "p_rows": [{"day": "2026-12-29", "card_gross": 1000, "card_net": 950, "cash": 200, "worked": true}]}` (repetir o dia corrige) |
| Vendas só com o total do mês | `create_financial_entries` | `kind: "receber"`, categoria Vendas, `paid: true`, no último dia do mês. Não soma com o dia a dia: vale o maior |
| Balanço do ano | `get_store_balance` | `{"p_org": "…", "p_unit": null, "p_year": 2026}` |
| Compras por fornecedor e mês | `get_supplier_months` | `{"p_org": "…", "p_unit": null, "p_from": "2026-01-01", "p_to": "2026-12-31"}` |
| Conferir o que foi importado | `get_finance_checks` | `{"p_org": "…"}`: total de planilha lançado como conta, duplicados e saídas sem conta |

O próprio app avisa no celular (Visão geral › Ativar avisos), mas não envia avisos para a IA: ela precisa consultar `contas_a_vencer` numa rotina (por exemplo, todo dia às 8h). O arquivo do boleto não é lido pela API; a linha digitável, sim.
