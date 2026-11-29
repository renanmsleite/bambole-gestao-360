# BUSINESS_RULES.md — Regras de negócio

Padrões: português brasileiro, BRL, datas DD/MM/AAAA, fuso America/Sao_Paulo. Todas as datas de negócio são **datas civis de São Paulo** (uma venda às 23h30 de 29/11 conta em 29/11).

## 1. Faturamento

- Fonte: tabela `sales`, status `concluida`. Vendas canceladas não contam.
- Valor = `total` = subtotal − desconto.
- **Hoje** = data local de hoje. **Semana** = de segunda-feira até hoje. **Mês** = dia 1 até hoje. **Ano** = 1º de janeiro até hoje.
- **Período** (seletor do cabeçalho) afeta: faturamento no período, vendas por canal, por marca e por vendedor. Os cartões fixos (hoje/semana/mês/ano) não mudam com o período.
- **Ticket médio (mês)** = faturamento do mês ÷ número de vendas do mês.
- **Vendas por marca**: valor do item com o desconto da venda **rateado proporcionalmente** entre os itens.

## 2. Metas

- Uma meta por mês por escopo (empresa inteira ou unidade). Cadastro em Configurações › Metas.
- **Dias úteis** = dias de funcionamento configurados (padrão: segunda a sábado). Feriados ainda não são descontados (ver roadmap).
- **% atingido** = faturamento do mês ÷ meta.
- **Meta diária necessária** = (meta − faturamento do mês) ÷ dias úteis restantes **incluindo hoje** (se hoje for dia útil).
- **Esperado até hoje** = dias úteis já encerrados (antes de hoje) ÷ dias úteis do mês.
- **Ritmo**: acima se % atingido > esperado + 3 p.p. (ou meta batida); abaixo se < esperado − 3 p.p.; senão no ritmo.
- **Projeção** = (faturamento do mês ÷ dias úteis decorridos incluindo hoje) × dias úteis do mês.

## 3. Venda → Financeiro (integração automática)

Ao registrar uma venda (`register_sale`), o sistema gera recebíveis na categoria "Vendas":

| Forma | Lançamento gerado |
|---|---|
| Dinheiro, PIX, transferência | Recebido na data da venda (entra no saldo) |
| Débito | Pendente, vencimento = data + `card_debit_days`, valor líquido da taxa de débito |
| Crédito | Uma parcela por mês: vencimento = data + `card_credit_days` × n; valor líquido da taxa de crédito |
| Boleto, crediário, outro | Parcelas pendentes a cada 30 dias, sem taxa |

- Arredondamento das parcelas: as primeiras com o valor arredondado; a última absorve a diferença. A taxa é calculada e arredondada **por parcela**.
- Taxa da venda fica em `fee_amount` do recebível e entra no resultado como despesa.
- Cancelar a venda cancela os recebíveis **pendentes** (recebidos permanecem e devem ser estornados manualmente).
- Venda com total zero (100% de desconto) não gera recebível.
- Cliente novo informado pelo nome só é criado se quem registra tem permissão de CRM.

## 4. Indicadores financeiros

- **Saldo financeiro** = soma dos saldos iniciais das contas ativas + tudo recebido − tudo pago (status `pago`).
- **Contas a pagar** = lançamentos `pagar` pendentes (total, quantidade e quanto vence em 7 dias).
- **Contas a receber** = `receber` pendentes **exceto cartões**.
- **Recebíveis de cartão** = `receber` pendentes de débito/crédito (líquidos de taxa). Permanecem pendentes até a baixa (conciliação).
- **Dívidas em atraso** = `pagar` pendentes com vencimento anterior a hoje.
- **Resultado operacional (mês)** = faturamento do mês − CMV − taxas de cartão do mês − despesas operacionais e financeiras com **competência** no mês.
  - CMV = Σ quantidade × custo unitário dos itens que têm custo informado. A Central mostra a cobertura (% do valor vendido com custo) e alerta se < 80%, porque sem custo o resultado fica superestimado.
  - Compra de mercadorias **não** é despesa do resultado (vira CMV quando vendida). Investimentos, retiradas de sócios e amortização de empréstimos também não entram.
- **Fluxo de caixa realizado** = entradas e saídas pagas por mês (regime de caixa), últimos 6 meses.

## 5. Clientes, estoque e marketing

- **Cliente ativo** = cliente com venda concluída nos últimos N dias (padrão 180, configurável).
- **Estoque a custo / a venda** = Σ quantidade × preço de custo / de venda, por unidade selecionada.
- **Campanhas em andamento** = status `ativa` e hoje entre início e fim.

## 6. Alertas estratégicos (somente com dados reais)

| Nível | Alerta | Condição |
|---|---|---|
| Crítico | Contas em atraso | atraso > 0 |
| Crítico | Caixa insuficiente | a pagar em 7 dias > saldo |
| Atenção | Recebíveis de cartão a conciliar | cartão pendente com vencimento passado |
| Atenção | Meta não cadastrada | sem meta no mês |
| Atenção | Abaixo do ritmo | ritmo "abaixo" após o primeiro dia útil |
| Atenção | Estoque abaixo do mínimo | itens com quantidade ≤ mínimo |
| Atenção | Tarefas urgentes | tarefas abertas com prioridade urgente |
| Informação | Custo incompleto | cobertura de custo < 80% |

## 7. Perfis e permissões

| Perfil | Padrão |
|---|---|
| Proprietário | Acesso total, inclusive Espaço dos Sócios. Não editável. |
| Administrador | Tudo, exceto Espaço dos Sócios; não concede perfil Proprietário |
| Financeiro | Financeiro completo, indicadores financeiros na Central, compras, relatórios, visão comercial |
| Marketing | Marketing, CRM, WhatsApp, e-commerce, agenda |
| Vendedor | Registrar vendas, CRM (sem excluir), WhatsApp, ver estoque, agenda |
| Colaborador | Central sem valores, agenda, biblioteca |

- Qualquer ação exige "ver" na mesma chave; remover "ver" remove todas as ações.
- Exceções individuais sobrepõem o perfil.
- Usuário restrito a uma unidade só vê/lança dados dela.
- Ninguém altera o próprio perfil; só proprietário concede/retira "Proprietário"; a empresa sempre mantém ao menos um proprietário ativo.

## 8. Dados e LGPD

- Sem dados demonstrativos em produção. A configuração inicial cria apenas cadastros de referência (canais, marcas, categorias, conta caixa).
- Clientes: consentimento explícito para marketing, com data. Anonimização remove dados pessoais e preserva o histórico de vendas.
- Dados de crianças não são coletados nesta fase.
- Auditoria registra quem alterou o quê e quando; não pode ser editada nem apagada pela aplicação.
