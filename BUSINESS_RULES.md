# BUSINESS_RULES.md — Regras de negócio

Padrões: português brasileiro, BRL, datas DD/MM/AAAA, fuso America/Sao_Paulo. Todas as datas de negócio são **datas civis de São Paulo** (uma venda às 23h30 de 29/11 conta em 29/11).

## 1. Faturamento

- Fonte: tabela `sales`, status `concluida`. Vendas canceladas não contam.
- Valor = `total` = subtotal − desconto. **Faturamento líquido** (Central, Comercial, metas) = vendas concluídas − devoluções registradas no período (§23).
- **Hoje** = data local de hoje. **Semana** = de segunda-feira até hoje. **Mês** = dia 1 até hoje. **Ano** = 1º de janeiro até hoje.
- **Período** (seletor do cabeçalho) afeta: faturamento no período, vendas por canal, por marca e por vendedor. Os cartões fixos (hoje/semana/mês/ano) não mudam com o período.
- **Ticket médio (mês)** = faturamento do mês ÷ número de vendas do mês.
- **Vendas por marca**: valor do item com o desconto da venda **rateado proporcionalmente** entre os itens.

## 2. Metas

- Cadastro em Comercial › Metas (§25). A meta mensal da loja toda é a usada aqui, no Open to Buy e no Planejamento.
- **Dias úteis** = dias de funcionamento configurados (padrão: segunda a sábado), menos fechamentos e mais aberturas especiais do calendário (Comercial › Cadastros).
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
- Cancelar a venda cancela os recebíveis **pendentes** e, se marcado, registra estorno do que já foi recebido (§23).
- Pagamento com vale-troca: o financeiro recebe só a diferença.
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

---

# Financeiro (v0.2.0)

## 9. Títulos, pagamentos e status

- **Título** = conta a pagar ou a receber (`financial_entries`). **Pagamento** = movimentação efetiva de caixa (`financial_payments`). Um título pode ter vários pagamentos (parciais).
- Em cada pagamento: **valor abatido** (reduz o saldo do título), **juros**, **multa** e **desconto**. Valor efetivo = abatido + juros + multa − desconto. Não é possível abater mais que o saldo em aberto.
- Status calculado automaticamente:

| Status | Regra |
|---|---|
| A vencer | sem pagamento, vencimento depois de hoje |
| Vence hoje | sem pagamento, vencimento hoje |
| Vencida | sem pagamento, vencimento antes de hoje |
| Parcialmente paga | pagamentos somam menos que o valor do título |
| Paga | pagamentos somam o valor do título (data = último pagamento) |
| Renegociada | substituída por um acordo de renegociação |
| Cancelada | cancelada com motivo (só sem pagamentos) |

- **Valor atualizado** (estimativa para títulos vencidos) = saldo em aberto + multa (% do título × saldo) + juros de mora (% ao mês × saldo × dias de atraso ÷ 30). Os percentuais vêm do próprio título. O valor real dos encargos é o informado no pagamento.
- Estornar um pagamento reabre o título. Alterar o valor recalcula o status; não pode ficar abaixo do já pago.
- **Parcelamento**: o total é dividido em N parcelas, as N−1 primeiras arredondadas e a última absorvendo a diferença. Vencimentos mensais no mesmo dia (ou a cada X dias). Competência: cada parcela no seu mês, ou todas numa data única.
- Data da venda × data do recebimento: recebíveis de venda guardam a data da venda (competência) e a data efetiva do recebimento (pagamento).

## 10. Recebíveis de cartão

- Operadora: prazos de débito e de crédito (por parcela), taxa de antecipação e conta de depósito.
- Taxa por **bandeira** e **faixa de parcelas**. Escolha: regra da bandeira > regra "todas"; entre iguais, a faixa mais estreita. Sem operadora na venda, valem as taxas padrão de Configurações.
- Por parcela: bruto = total ÷ N; taxa = bruto × % (arredondada por parcela); líquido = bruto − taxa; data prevista = data da venda + prazo × n.
- **Divergência**: na baixa, informa-se o valor efetivamente depositado. Se menor, o título é fechado e a diferença registrada como divergência (despesa financeira no DRE), listada para contestação.

## 11. Fluxo de caixa e projeções

- Saldo disponível = saldos iniciais das contas + recebimentos − pagamentos (efetivos) até hoje. Transferências entre contas não mudam o total.
- Saldo inicial do período = saldo antes da data inicial; saldo final = inicial + entradas − saídas do período.
- Saldo comprometido = contas a pagar em aberto vencidas ou vencendo em até 30 dias.
- Projeção em N dias (7, 15, 30, 60, 90, 180) = disponível + a receber com vencimento até a data − a pagar com vencimento até a data. A pagar vencido entra (é obrigação); **a receber vencido há mais de 30 dias fica fora** (recebimento incerto) e é mostrado à parte.
- Limitação: despesas recorrentes ainda não lançadas não entram na projeção. Lance-as com antecedência (parcelamento mensal) ou use o orçamento como referência.

## 12. DRE gerencial

Linhas: Receita bruta → (−) descontos e impostos → Receita líquida → (−) CMV → Lucro bruto → (−) despesas variáveis → Margem de contribuição → (−) despesas fixas → Resultado operacional → (+/−) financeiras → Resultado líquido.

| Item | Competência | Caixa |
|---|---|---|
| Receita bruta | vendas (subtotal) pela data da venda + outras receitas por competência | recebimentos de vendas (brutos de taxa) + outras receitas recebidas |
| Descontos | desconto das vendas | — (já líquido) |
| Impostos sobre vendas | categoria "dedução" por competência | pagos no mês |
| CMV | **custo dos itens vendidos** (quantidade × custo unitário) | **compras de mercadoria pagas** (rotulado como tal) |
| Despesas variáveis | taxas de cartão das vendas + categorias variáveis | taxas proporcionais aos recebimentos + variáveis pagas |
| Despesas fixas | categorias fixas (e sem categoria, sinalizado) | fixas pagas |
| Receitas financeiras | rendimentos, descontos obtidos, juros recebidos | idem, pela data |
| Despesas financeiras | juros/multas pagos, juros das parcelas de dívidas e renegociações, descontos concedidos e divergências | idem, pela data |

- **Compra de estoque não é CMV.** Fica em "Fora do resultado" (competência); o CMV vem do custo informado nos itens vendidos. A tela mostra a cobertura de custo e alerta abaixo de 80%.
- **Principal de empréstimo não é despesa.** Parcelas de dívidas entram apenas pelos juros; o principal aparece em "Fora do resultado" como amortização. A entrada do empréstimo é captação, não receita.
- **Renegociação**: a despesa original continua na sua competência; as novas parcelas entram no DRE só pela diferença (juros), rateada nas parcelas. No caixa, cada pagamento divide-se proporcionalmente entre principal (categoria original) e juros.
- Investimentos, retiradas de sócios e aportes ficam fora do resultado.

## 13. Endividamento e prioridades

- Saldo devedor = principal contratado − principal já pago (pagamento × principal da parcela ÷ valor da parcela). Price: parcela fixa; SAC: amortização constante; sem juros: principal ÷ N.
- Dívida quitada automaticamente quando todas as parcelas estão pagas.
- Evolução: saldo devedor de empréstimos, financiamentos, cartões, tributos e renegociações no fim de cada mês. Contas operacionais de fornecedores aparecem à parte (ciclo normal de compras).
- **Prioridade de pagamento** (0–100): risco operacional até 40 (marcada como crítica 40; folha, aluguel, tributos, energia, pró-labore 35; acordo de renegociação 30; mercadoria 25; demais 10) + vencimento até 30 (atrasado 30; até 7 dias 22; 15 dias 14; 30 dias 8) + custo financeiro até 30 (juros a.m. × 5 + multa × 2 + 10 se acordo atrasado). Apoio à decisão, não regra automática.

## 14. Inteligência financeira (critérios)

| Alerta | Critério |
|---|---|
| Risco de falta de caixa | projeção negativa em até 90 dias (crítico se até 30) |
| Concentração de vencimentos | uma semana ≥ 50% ou um dia ≥ 30% do a pagar dos próximos 30 dias |
| Crescimento do endividamento | saldo devedor +10% e +R$ 1.000 em 90 dias |
| Redução de margem | margem bruta do último mês fechado ≥ 3 p.p. abaixo da média dos 2 anteriores, com custo informado em ≥ 80% das vendas |
| Despesa acima do orçamento | despesa do mês > orçamento + 10% |
| Despesa acima da média | > média de 3 meses + 30% e diferença ≥ R$ 300 |
| Divergências de recebimento | recebimentos a menor nos últimos 60 dias; cartões vencidos sem baixa |
| Necessidade de capital de giro | saldo projetado em 30 dias < reserva mínima (média mensal de despesas fixas dos últimos 3 meses) |
| Capacidade para novas compras | saldo projetado em 60 dias − reserva mínima |

Sem dados suficientes, o alerta não é emitido.

## 15. Importação de planilhas

- Formatos: CSV (separador detectado; UTF-8 ou Latin-1) e XLSX (primeira aba). Até 5 MB e 2.000 linhas.
- Contas: colunas `descricao`, `valor`, `vencimento` (obrigatórias), `fornecedor`/`cliente`, `categoria`, `emissao`, `competencia`, `documento`, `codigo_de_barras`, `centro_de_custo`, `observacoes`. Categoria e fornecedor são associados pelo nome.
- Extrato: `data`, `descricao`, `valor` (com sinal) ou `credito`/`debito`, `documento`.
- Fluxo: arquivo → prévia (válidas, com erro, duplicadas) → confirmação. Nada é gravado antes da confirmação; o servidor revalida cada linha.
- Duplicidade: hash (tipo, vencimento, valor, descrição, documento, favorecido) com índice único no banco. No extrato, lançamentos idênticos no mesmo arquivo recebem índice de ocorrência.

## 16. Simuladores

Precificação (preço = custo ÷ (1 − Σ%)), markup × margem, margem de contribuição, promoções (resultado com desconto, preço mínimo e desconto máximo para a margem desejada, volume necessário), ponto de equilíbrio, meta de faturamento, empréstimos (Price/SAC, CET pela TIR incluindo tarifas), antecipação (desconto pro rata e custo efetivo), capital de giro (ciclo financeiro e NCG), investimentos (payback, VPL, TIR) e contratação (CLT; Simples sem INSS patronal, Presumido/Real com 27,8%; percentuais são premissas editáveis).

# Compras e Fornecedores (v0.3.0)

## 17. Pedido de compra
- Fluxo: rascunho → aguardando aprovação → aprovado → parcialmente recebido → recebido; cancelado a qualquer momento antes de entregas ou pagamentos.
- Total = Σ(quantidade × custo × (1 − desconto%)) − desconto do pedido + frete.
- Aprovação é sempre manual e exige a permissão `compras.aprovacao` (edição). Nenhuma automação, regra ou IA aprova pedidos.
- Pedido aprovado não pode ser editado; para mudar, cancele (se não houver entrega nem pagamento) e emita outro.

## 18. Pedido → Financeiro (sem duplicidade)
- Na aprovação são criadas N parcelas em contas a pagar, uma por prazo (`payment_days`), com valor total ÷ N (centavos de arredondamento na última), categoria "custo de mercadoria", fornecedor e vínculo ao pedido.
- Vencimento = data-base + prazo. Data-base = data do pedido ou previsão de entrega. Com base "entrega", o primeiro recebimento redata as parcelas ainda não pagas pela data real.
- Um índice único (pedido, parcela) e a verificação na RPC impedem gerar parcelas duas vezes. Cancelar o pedido cancela as parcelas pendentes.
- Compra de mercadoria é saída de caixa, não CMV: o custo entra no DRE quando a peça é vendida.
- Compras não registra pagamentos; a baixa é feita no Financeiro.

## 19. Entregas
- Quantidade recebida não pode passar da pedida. Itens vinculados a produto entram no estoque (menos avariados).
- Divergência de nota: diferença entre valor da NF e valor recebido maior que 1% ou R$ 1,00.

## 20. Indicadores por fornecedor
Vendas do fornecedor = vendas concluídas das marcas vinculadas a ele, com desconto da venda rateado.
| Indicador | Fórmula | Indisponível quando |
|---|---|---|
| Total comprado | Σ pedidos aprovados/recebidos no período | — |
| Total vendido | Σ vendas das marcas | sem marcas vinculadas ou sem permissão em Comercial |
| Margem de contribuição | vendas − CMV − taxas de cartão rateadas − deduções (impostos) rateadas pelo faturamento | custo informado em menos de 80% das vendas |
| Participação no faturamento | vendas do fornecedor ÷ faturamento total | idem vendas |
| Capital investido | estoque das marcas a custo | estoque não cadastrado |
| Giro | CMV ÷ estoque a custo, anualizado | sem estoque ou custo |
| Cobertura (dias) | estoque ÷ CMV diário | sem estoque ou custo |
| Rentabilidade | MC ÷ capital investido, anualizada | sem estoque ou MC |
| Prazo médio de pagamento | média dos dias entre emissão e vencimento ponderada pelo valor | sem permissão no Financeiro |
| Em aberto / vencido | saldo dos títulos pendentes do fornecedor | sem permissão no Financeiro |
Indicador sem base aparece como "Indisponível" com o motivo, nunca como zero.

## 21. Open to Buy
- Vendas previstas por mês = meta do mês; sem meta, média dos 3 últimos meses fechados.
- CMV % = histórico dos 3 meses (se o custo cobrir ≥ 80% das vendas); senão, o parâmetro (padrão 50%).
- Estoque final desejado = custo mensal previsto × meses de cobertura (padrão 2).
- OTB mercadoria = vendas previstas a custo + estoque final desejado − estoque atual a custo − pedidos aprovados não recebidos com entrega no horizonte.
- Capacidade financeira = saldo projetado no fim do horizonte − reserva de 1 mês de despesas fixas (média de 3 meses).
- OTB final = menor entre os dois, nunca negativo. Sem meta e sem histórico, o OTB é "indisponível".

## 22. Sugestões de compra (critérios)
| Sugestão | Critério |
|---|---|
| Reposição | cobertura < 30 dias e MC ≥ 25% |
| Redução | cobertura > 150 dias ou giro < 2x/ano |
| Renegociação | valor vencido > 0; ou MC < 15%; ou prazo médio abaixo da cobertura e menor que 60 dias |
| Redistribuição | diferença de rentabilidade entre marcas ≥ 50 p.p. |
| Caixa | OTB zerado ou limitado pelo caixa |
A IA recebe esses sinais e os indicadores, pode explicá-los e priorizá-los, mas não aprova pedidos, não paga e não altera dados.

# Comercial (v0.4.0)

## 23. Faturamento, devoluções e cancelamentos
- **Faturamento líquido** = vendas concluídas (subtotal − desconto) − devoluções registradas na janela. Devolução reduz o faturamento **na data em que acontece**, não na data da venda.
- **Valor devolvido** de um item = preço vendido × quantidade × (total ÷ subtotal da venda): o desconto da venda é rateado.
- **Devolução com reembolso** gera saída paga no financeiro (categoria "Devoluções e estornos de vendas"). **Troca** gera vale com saldo; a próxima venda pode usar o vale e o financeiro recebe só a diferença.
- Não é possível devolver mais do que foi vendido nem cancelar uma venda que já teve devolução ou troca.
- **Cancelamento** tira a venda do faturamento, cancela recebíveis pendentes, devolve peças ao estoque e, se marcado, registra estorno do que já foi recebido. Exige a permissão `comercial.devolucoes` (edição) e um motivo.
- **DRE**: competência — devoluções na linha "(−) Devoluções"; estornos e reembolsos não entram de novo; CMV usa peças vendidas menos devolvidas. Caixa — reembolsos e estornos pagos entram como devolução.
- **Estoque**: item com produto cadastrado baixa o estoque na venda e volta no cancelamento ou na devolução marcada "volta ao estoque". Cada movimento fica em `stock_movements`.

## 24. Importação de vendas do ERP
- Uma linha por item; linhas com o mesmo documento formam uma venda. Colunas reconhecidas por sinônimos (documento/nf/cupom, data, hora, cliente, telefone, vendedor, canal, campanha, forma de pagamento, parcelas, desconto da venda, produto, SKU, marca, categoria, tamanho, cor, quantidade, preço, preço de tabela, desconto do item, total do item, custo).
- Duplicidade: (empresa, origem, documento) é único; reimportar o mesmo arquivo ignora vendas existentes. Sem coluna de documento, a prévia avisa que não há proteção.
- Por padrão a importação **não** gera financeiro nem baixa estoque (histórico). Ligar essas opções só para vendas ainda não registradas no financeiro.
- Vendedor e marca inexistentes são criados; canal é casado por nome ou pelo tipo; campanha inexistente não é criada (vira aviso). Venda com erro não derruba o lote.
- Sem hora, a venda fica fora da análise de horários (`time_known = false`).
- API futura: adaptador por ERP (`src/lib/commercial/erp/adapter.ts`) chama a mesma `import_sales` com origem `api`.

## 25. Metas e simulador
- Metas por período (dia, semana de segunda a domingo, mês, ano) e por dimensão (loja, vendedor, canal, marca, campanha). Meta de marca usa o valor dos itens com desconto rateado; as demais, o total das vendas; só a meta geral desconta devoluções.
- **Dias de funcionamento** = dias da semana configurados − datas fechadas + aberturas especiais do calendário.
- **Valor diário necessário** = (meta − realizado) ÷ dias de funcionamento restantes, incluindo hoje.
- Simulador: diária necessária; vendas necessárias = meta ÷ ticket; ticket necessário = diária ÷ vendas por dia; margem estimada = meta × (MC% − outras variáveis%); resultado operacional = margem − despesas fixas; ponto de equilíbrio = fixas ÷ (MC% − outras variáveis%). Premissa ausente = resultado indisponível.

## 26. Indicadores e inteligência comercial
| Indicador | Fórmula | Indisponível quando |
|---|---|---|
| Ticket médio | vendas brutas ÷ nº de vendas | sem vendas |
| Peças por atendimento | peças ÷ nº de vendas | sem vendas |
| Desconto médio | (desconto da venda + (tabela − vendido) × qtd) ÷ (subtotal + desconto de itens) | sem vendas; sem preço de tabela só conta o desconto da venda (sinalizado) |
| Margem de contribuição | faturamento líquido − CMV − taxas de cartão − impostos sobre vendas | custo em < 80% das vendas ou sem acesso ao financeiro |
| Taxa de conversão | vendas nos dias com fluxo ÷ atendimentos registrados | sem fluxo registrado |
| Comparações | hoje × mesmo dia da semana anterior; semana, mês e ano até a mesma data; período × período anterior de mesma duração e mesmo período do ano anterior | base zero (sem %) |

Oportunidades por regra (exigem ≥ 20 vendas): PA < 1,8 com ≥ 50% de vendas de 1 peça; faixa de ticket com ≥ 35% das vendas; vendedor com PA 20% abaixo da equipe ou desconto ≥ 10%; marca com margem ≥ média + 10 p.p. e participação < 10%; dia da semana com média < 60% do melhor; janela de 2 h com ≥ 25% das vendas; campanha com maior retorno sobre a verba.

# Marketing Studio (v0.5.0)

## 27. Planejamento e calendário comercial
- Datas calculadas por ano: Volta às aulas (10/01 a 20/02), Carnaval (Páscoa − 47), Dia do Consumidor (15/03), Páscoa (algoritmo de Meeus), Dia das Mães (2º domingo de maio), Festas juninas (01/06 a 15/07), Férias de julho, Dia dos Avós (26/07), Dia dos Pais (2º domingo de agosto), Dia do Cliente (15/09), Dia das Crianças (12/10), Black Friday (sexta após a 4ª quinta de novembro), Natal, Réveillon e Aniversário da Bambolê (data de fundação cadastrada).
- Cada data tem relevância e antecedência recomendada; a data "entra" no período quando o preparo começa nele.
- Meta do plano: a informada no plano ou a soma das metas mensais gerais do Comercial. Verba comprometida = investimento previsto das campanhas no período.

## 28. Radar semanal (critérios)
| Sinal | Regra |
|---|---|
| Data sem campanha | preparo já começou e nenhuma campanha agendada cobre a data (prioridade máxima para relevância muito alta) |
| Estoque parado | produto com estoque > 0 sem venda há N dias (padrão 60) |
| Desconto máximo | 1 − custo ÷ (preço × (1 − margem mínima)); padrão de margem mínima 35%; zero = sem espaço para desconto |
| Público interessado | clientes que compraram a marca do produto nos últimos 365 dias; comunicação só para quem consentiu (LGPD) |
| Meta | falta ÷ dias de funcionamento restantes |
| Caixa | saldo projetado em 30 dias negativo → evitar mídia paga e cachês |
| Verba | campanhas do plano vigente acima do orçamento |
| Grupo VIP | nenhuma mensagem planejada para 7 dias e último envio há 4+ dias |
| Tráfego | ROAS de 30 dias abaixo de 100 ÷ margem de contribuição % |
Sem estoque cadastrado, o radar não recomenda promoção de produto.

## 29. Tráfego pago
CTR = cliques ÷ impressões; CPC = gasto ÷ cliques; CPM = gasto ÷ impressões × 1.000; CAC = gasto ÷ conversões; ROAS = receita atribuída ÷ gasto; ROAS de equilíbrio = 100 ÷ MC%; resultado após anúncios = receita × MC% − gasto. MC% vem dos últimos 90 dias do Comercial (ou é informada para simulação). Sem MC%, não há veredito.

## 30. Estúdio criativo e aprovação
- A IA recebe: identidade visual, lista de arquivos da biblioteca (e até 4 imagens de logo/referências em briefings, storyboards, carrosséis e campanhas), produto com preço, estoque e desconto máximo, campanha e as condições comerciais **vigentes hoje**. Campanha encerrada vai marcada como encerrada e sem condições.
- Regras fixas: falar com pais e responsáveis (nunca apelo direto à criança — Conanda 163/CONAR); não inventar preço, desconto, prazo ou estoque (usar marcadores); "escassez real" só com estoque informado; não afirmar que gerou imagens.
- Toda peça nasce como rascunho. Fluxo: rascunho → em aprovação → aprovada/reprovada. Posts: ideia → produção → aprovação → aprovado → publicado. VIP: rascunho → em aprovação → aprovada → enviada. Campanhas só são agendadas/iniciadas aprovadas.
- Publicar e enviar são marcações manuais (a plataforma não publica em redes nem envia WhatsApp). O banco recusa publicado/enviado sem aprovação prévia.
- Resultado da campanha: vendas com a campanha marcada no Comercial − devoluções; margem = faturamento − custo − taxas (exige 80% de custo informado); investimento considerado = maior entre o previsto e (tráfego + cachês + permutas).
- Sugestões semanais por IA são geradas sob demanda e ficam salvas. Execução agendada automática depende de infraestrutura de agendamento ainda não ligada.

## 31. CRM: cadastro e perfil
- Cliente único por telefone (últimos 11 dígitos, com ou sem 55) ou e-mail. Vendas ligam o cliente pelo telefone (núcleo `create_sale_core`).
- Total gasto = vendas concluídas − devoluções. Frequência = média de dias entre datas de compra distintas (exige 2+ compras). Canal preferido = canal com mais vendas.
- Preferências declaradas (cadastro) e observadas (compras) aparecem separadas; segmentos por marca/tamanho/categoria aceitam qualquer uma das duas.

## 32. Segmentos e RFM
- Novos: primeira compra há até `crm_new_days` (30). VIP: gasto em 12 meses ≥ `crm_vip_min_spent` (R$ 2.000). Recorrentes: ≥ `crm_recurrent_min_orders` (3) compras em 12 meses. Alto valor: quintil 5 de gasto total. Potenciais: sem compra ou 1 compra há até 90 dias. Inativos: 30/60/90/180+ dias desde a última compra.
- RFM só entre quem comprou: R (recência) invertida em quintis, F por número de compras (desempate por valor), M por valor. Grupos: Campeões (R≥4, F≥4, M≥4), Leais (R≥3, F≥4), Novos/Promissores (R≥4, F≤2), Potenciais leais (R≥3, F 2–3), Não pode perder (R≤2, F≥4), Em risco (R≤2, F≥2), Perdidos (R=1), Hibernando (demais).

## 33. Oportunidades e fila do dia
- Recompra: 2+ compras e dias sem comprar entre 0,9× e 2× o intervalo médio. Reativação: 60 a 400 dias. Fidelização: 1 compra há 15–60 dias, ou gasto em 12 meses entre 75% e 100% do mínimo VIP. Complementar: compra nos últimos 30 dias.
- Novidades: produto com estoque das marcas mais compradas, no tamanho do cliente, recebido em entrega de compra ou cadastrado nos últimos 30 dias. Oferta: produto parado (sem venda há `stale_stock_days`) com custo que permite desconto mantendo `marketing_min_margin_pct`; desconto máximo = 1 − custo ÷ (preço × (1 − margem mínima)). Upgrade: maior tamanho comprado há 150+ dias → próximo tamanho da escala PM, RN, P, M, G, GG, 1…20 com estoque.
- Novidades e oferta só aparecem com produto em estoque; sem estoque registrado, recompra e reativação aparecem sem sugestão de peças.
- Fila: até 30 tarefas/dia, uma por cliente, prioridade (1 recompra; 1 reativação de VIP; 2 demais), sem duplicar tarefa pendente do mesmo tipo; aniversários do mês de crianças registradas com consentimento.

## 34. Contato, mensagens e consentimento
- A plataforma nunca envia mensagens: gera link wa.me com texto editável; o envio é da vendedora. Integração com a API oficial do WhatsApp Business ainda não existe e, quando existir, também dependerá de aprovação humana.
- Tipos que oferecem produto (novidades, reativação, recompra, oferta, complementar, upgrade, fidelização, aniversário) exigem consentimento de marketing no canal. Agradecimento e satisfação de compra feita não exigem, salvo recusa de pesquisa.
- Recusa ("não quer contato") é registrada como consentimento negado e bloqueia ofertas. Registros de consentimento não são editados nem apagados.
- IA de abordagem: recebe primeiro nome, histórico agregado, preferências, peças em estoque escolhidas e somente condições de campanhas vigentes; proibida de inventar preço/desconto e de citar dados de crianças.

## 35. Pós-venda
- Venda concluída com cliente (até 30 dias atrás) cria agradecimento em `crm_thanks_days` (0) e satisfação em `crm_satisfaction_days` (7). Desligável em Regras. Cancelamento cancela as tarefas pendentes da venda.
- Concluir tarefa registra atendimento (canal, tipo, resultado) no histórico do cliente.

## 36. Fidelidade
- Programa e cupons nascem em rascunho; só proprietário ativa (gatilho). Alteração de valores por não proprietário em programa ativo volta para "aguardando aprovação".
- Base do acúmulo = subtotal − desconto − vale-troca usado. Pontos = piso(base × pontos por real); cashback = base × % (se base ≥ compra mínima). Validade por lançamento. Cancelamento lança estorno do que a venda gerou.
- Saldo = créditos não vencidos + débitos/estornos (nunca negativo). Resgate exige programa ativo, mínimo de pontos e saldo; cupom exige ativo, validade, titular e limite de usos. O desconto é aplicado na venda; o CRM registra o uso.

## 37. Dados de crianças (LGPD art. 14)
- Opcional; apenas apelido (≤ 30 caracteres), mês/ano de nascimento e tamanho atual. Sem nome completo, documento, foto, escola ou dia de nascimento.
- Exige consentimento específico do responsável (verificado no banco) e tem finalidade fixa: sugerir tamanho e lembrar o mês de aniversário. Pode ser excluído a qualquer momento e é apagado na anonimização.

## 38. Estoque: livro de movimentações
- Todo saldo muda por `apply_stock`, que grava o movimento (motivo, origem, unidade, quantidade, saldo após, custo unitário, responsável). Alterar `stock_levels.quantity` diretamente gera um ajuste com origem `saldo_direto`. Movimentos não são editados nem apagados.
- Integridade: para todo produto, soma dos movimentos = soma dos saldos (coberto por teste).
- Saída, transferência e devolução ao fornecedor não podem exceder o disponível (saldo − reservas). Vendas podem deixar saldo negativo (a venda aconteceu); o painel sinaliza.
- Ajuste e fechamento de inventário exigem `estoque.ajuste`. Ajuste exige motivo.

## 39. Custo médio
- Em cada entrada com custo (entrada manual, recebimento de compra, importação "somar"): custo = (saldo total × custo atual + quantidade × custo da entrada) ÷ (saldo total + quantidade). Sem saldo anterior ou custo anterior, vale o custo da entrada.
- Saídas não alteram o custo. A venda grava o custo do produto no item (CMV).

## 40. Reservas
- Reserva ativa e não vencida reduz o disponível da unidade. Vencida deixa de bloquear automaticamente. Marcar como vendida não baixa o estoque: a baixa acontece ao registrar a venda.

## 41. Inventário
- Na abertura, cada produto do escopo recebe o saldo esperado. Contagem por produto ou código (bipagem soma). No fechamento, ajuste = contado + movimentos ocorridos após a contagem do item − saldo atual, preservando vendas durante a contagem. "Zerar não contados" só em inventário completo.

## 42. Indicadores de estoque
- Receita e CMV por produto vêm de itens de vendas concluídas, líquidos de devoluções (preço do item, sem rateio do desconto geral da venda).
- Giro 12m = CMV 12m ÷ estoque atual a custo (aproximação: sem histórico de saldo médio); só com custo em ≥ 80% da receita. Cobertura = peças ÷ (vendidas 90d ÷ 90). Sell-through 90d = vendidas ÷ (vendidas + saldo). Margem potencial = 1 − custo ÷ venda do estoque.
- Idade = dias desde a última entrada (entrada, compra, importação); sem entrada, data de entrada informada ou cadastro.
- Curva ABC por receita 12m acumulada: A até 80%, B até 95%, C o resto e sem venda.
- Insuficiente: disponível ≤ mínimo, ou vendendo com cobertura menor que o prazo de reposição. Grade incompleta: modelo com algum tamanho zerado e outro com estoque.

## 43. Marcas
- Investimento = estoque atual a custo; compras = recebido em pedidos dos últimos 12 meses. Margem, giro e GMROI (lucro bruto 12m ÷ estoque a custo) exigem custo em ≥ 80% da receita da marca; o CMV é extrapolado na proporção da receita com custo.
- Parado = peças com idade acima de `stale_stock_days` e sem venda em 90 dias. Reposição = Σ max(0, demanda diária × cobertura alvo − disponível) dos produtos que venderam.

## 44. Sugestões de estoque
- Reposição: 2+ vendas em 90d e (cobertura < prazo de reposição + 15 ou disponível ≤ mínimo). Sugerido = demanda × (cobertura alvo + prazo) − disponível − pendente em pedidos aprovados. O total é comparado ao saldo das contas (Financeiro).
- Campanha: 3+ peças, 31–120 dias, cobertura acima do alvo, margem de contribuição a preço cheio ≥ mínima, fora de campanha agendada/ativa; ordem por clientes com consentimento que preferem a marca e usam o tamanho (CRM).
- Liquidação: idade > 90 dias, ou sem venda em 90 dias e idade > dias de parado. Desconto máximo = 1 − custo ÷ (preço × (1 − custos variáveis − margem mínima)). Sugerido = mínimo entre o máximo e 25% (91–180 dias) ou 40% (mais de 180). Sem custo ou sem custos variáveis conhecidos, não há desconto sugerido; se o máximo for 0, a orientação é negociar com o fornecedor, kit ou brinde.
- Custos variáveis: valor configurado em Regras; vazio = (impostos + despesas variáveis) ÷ receita bruta do DRE dos últimos 90 dias.
- Complementar: pares de produtos presentes em 2+ vendas nos últimos 12 meses, com o complemento em estoque.
- Marcas para investir: faturamento em 90d, sell-through ≥ 35%, parado < 20%, margem ≥ mínima. Revisar: parado ≥ 35%, margem < mínima, giro < 1,5 ou estoque sem venda em 90d.
- Importação: id externo da origem → código de barras → SKU. "Definir" ajusta o saldo para o da planilha; "somar" entra com custo; o e-commerce não sobrescreve o saldo da loja.

## 45. Atendimento por WhatsApp
- Um atendimento por telefone aberto de cada vez. Atendimento novo vincula o cliente pelos últimos 11 dígitos do telefone. Cada atendimento é uma oportunidade com funil.
- Visibilidade: quem tem `whatsapp.todos` vê tudo; os demais veem os próprios e os não atribuídos (RLS em atendimentos, mensagens, notas e etiquetas).
- Distribuição "menor carga": novo atendimento sem responsável vai para o vendedor ativo, disponível e com usuário que tiver menos atendimentos abertos (desempate por nome).
- Venda perdida exige motivo (preço, sem tamanho, sem estoque, sem resposta, comprou em outro lugar, frete/prazo, só pesquisando, não gostou, pagamento, outro). Mudanças de etapa ficam em `wa_stage_history`.

## 46. Janela, templates e consentimento
- Texto livre pela API só até 24 horas depois da última mensagem do cliente. Fora disso, só template com status aprovado.
- Template de marketing exige cliente identificado com consentimento atual (último registro) de WhatsApp para ofertas. Utilidade (pedido, retirada, pós-venda da compra) não exige.
- Aprovar template exige `whatsapp.config` (edição) e o ID do template na Meta. Aprovado não pode ser editado.
- Mensagem recebida com "SAIR", "PARAR", "STOP", "CANCELAR" ou "DESCADASTRAR" registra recusa de ofertas por WhatsApp.
- No modo manual a plataforma não envia: abre o WhatsApp da vendedora com o texto e registra o que ela informar como enviado.

## 47. Tempo de resposta e painel
- 1ª resposta = primeira mensagem enviada depois da primeira mensagem do cliente. No modo manual, depende dos horários registrados. Meta configurável (padrão 15 min).
- Conversão = concluídas (inclui pós-venda) ÷ (concluídas + perdidas). Também é mostrada sobre todos os atendimentos do período.
- Vendas originadas no WhatsApp = vendas concluídas do período com canal do tipo WhatsApp ou vinculadas a um atendimento (sem contar duas vezes).
- Pendente = atendimento aberto cuja última mensagem é do cliente.

## 48. Recuperação
- Atendimentos abertos em identificação, produtos apresentados, aguardando resposta ou negociação, sem mensagem há `wa_recovery_days` (padrão 2) dias ou com data de retomada vencida. A tela informa se a janela está aberta e se há consentimento. A orientação é uma tentativa e depois registrar a perda.

## 49. Campanhas de WhatsApp
- Público montado pelos critérios do CRM (segmento automático, segmento personalizado, dias sem comprar). O banco grava só clientes não anonimizados, com telefone válido e consentimento atual; os excluídos são contados.
- Aprovação por `whatsapp.campanhas` (edição). Template, se usado, precisa estar aprovado. Depois de aprovada, texto, template e público não mudam.
- Envio manual só em campanha aprovada; cada envio registra interação no CRM. Envio pela API usa template de marketing aprovado e passa pelas mesmas checagens do envio individual.

## 50. Grupo VIP
- Planejamento, aprovação, ofertas com validade, calendário, materiais e métricas ficam no Marketing Studio. A publicação no grupo é manual (copiar texto e materiais). Oferta vencida não é oferecida para cópia. A plataforma não presume nem usa API de grupos.

## 51. Tarefas
- Status: caixa de entrada, a fazer, em andamento, aguardando, em revisão, concluída, cancelada. Abertas = todas menos concluída e cancelada.
- Quem vê: quem tem `agenda.todos`, o criador e o responsável.
- Ao ir para "em revisão", o criador é avisado. Comentários avisam o responsável e o criador, nunca o autor.
- Subtarefas têm um nível só. A mãe não conclui com subtarefa aberta.

## 52. Dependências
- Mesma organização, sem ciclos. Com dependência aberta, a tarefa não vai para em andamento, em revisão nem concluída. Quando a última dependência fecha, o responsável recebe "Tarefa liberada".

## 53. Recorrência
- Regras: diária (a cada N dias), semanal (dias da semana, a cada N semanas), mensal (dia do mês, ajustado para o último dia quando o mês é menor), anual, com data final opcional. Exige prazo.
- A próxima ocorrência nasce ao concluir ou cancelar a atual, com o checklist zerado, e nunca é duplicada dentro da série. Eventos recorrentes são expandidos na agenda sem gravar cópias.

## 54. Agenda integrada
- Cada fonte só aparece para quem tem a permissão do módulo: financeiro (vencimentos), marketing (campanhas e posts), compras (entregas previstas). Eventos privados: só criador e participantes. Lembretes: só o dono.

## 55. Caixa de entrada inteligente
- A IA só sugere. Responsável e projeto sugeridos precisam existir na organização. A conversão em tarefa, lembrete, evento ou anotação é sempre um clique do usuário, que pode alterar tudo antes. Sem chave da Anthropic, as sugestões vêm de regras de palavras-chave.

## 56. Notificações
- No app: atribuição, comentário, revisão, liberação, lembrete e resumo diário (uma por pessoa por dia). E-mail e push ainda não estão configurados; nenhuma tela promete esse envio.

## 57. Google Calendar
- Feed ICS pessoal e somente leitura, com o que a pessoa já pode ver. O link é secreto, revogável, e só o hash do token fica no banco. A sincronização nos dois sentidos depende de OAuth do Google (ainda não configurado).

## 58. Colaboradores e dados confidenciais
- Diretório profissional (nome, cargo, unidade, contato de trabalho): visível para toda a equipe.
- Dados pessoais (CPF, nascimento, contatos pessoais, endereço, emergência): só a própria pessoa e quem tem `equipe.dados_pessoais`. O CPF é validado pelos dígitos verificadores e exibido mascarado.
- Remuneração: só a própria pessoa e quem tem `equipe.remuneracao`.
- Observações não podem conter diagnósticos ou informações de saúde. Atestados vão para Documentos, sempre como confidenciais.
- A auditoria das tabelas confidenciais não guarda valores.

## 59. Escalas
- Um colaborador não pode ter dois turnos sobrepostos no mesmo dia, nem turno e folga juntos. O intervalo tem de ser menor que o turno.
- A grade compara o total da semana com a carga semanal prevista na ficha. Conformidade com a CLT e com a convenção coletiva é conferida pela contabilidade.

## 60. Jornada (controle administrativo)
- **Não é registro oficial de ponto.** Não atende, nem foi validado para atender, à Portaria MTP nº 671/2021 (REP-C, REP-A ou REP-P), e a interface diz isso. Uso: organização interna.
- Cada pessoa registra só a própria jornada, com o horário do servidor, na sequência entrada → (início/fim de intervalo) → saída.
- Ajustes são feitos pela gestão como registros novos, com motivo de pelo menos 5 caracteres. Anulação exige motivo e mantém o registro visível. Não existe edição nem exclusão.
- A tela consolidada compara o previsto na escala com o registrado e marca dias incompletos e dias ajustados. A diferença não é banco de horas nem base de folha.

## 61. Folgas e férias
- Tipos: folga, férias, compensação, afastamento e outro. Duração máxima de 91 dias por pedido.
- O colaborador solicita para si mesmo e pode cancelar enquanto o pedido estiver pendente. Só a gestão aprova ou recusa. Ausências aprovadas não se sobrepõem.
- O pedido avisa quem tem gestão; a decisão avisa o colaborador. O resumo de férias é informativo: período aquisitivo e concessivo seguem a CLT, com a contabilidade.

## 62. Comissões
- Base = vendas concluídas no mês − devoluções (`kind = devolucao`) registradas no mês sobre vendas do vendedor. Trocas não reduzem a base.
- Comissão = base × % do vendedor. Bônus = base × % de bônus quando a meta mensal do vendedor é atingida.
- Fechamento: só de meses encerrados e só com `equipe.remuneracao` (editar). Os valores ficam congelados. Opcionalmente gera conta a pagar (exige criar no Financeiro). Reabrir só enquanto a conta não estiver paga, e reabrir exclui a conta.
- Visibilidade: cada vendedor vê só a própria comissão; os valores dos demais só aparecem para quem tem `equipe.remuneracao`.
- É cálculo gerencial; os reflexos trabalhistas são da contabilidade.

## 63. Desempenho comercial
- Quem tem Comercial vê todos os vendedores; os demais veem só o próprio desempenho.
- Peças por atendimento = peças vendidas ÷ vendas. Conversão na loja = vendas nos dias com atendimentos registrados ÷ atendimentos registrados. Conversão no WhatsApp = conversas atribuídas que chegaram a "venda concluída" ou "pós-venda" ÷ conversas atribuídas no período.
- Metas batidas = metas mensais de vendedor em que o faturamento do mês alcançou o valor da meta.

## 64. Universidade Bambolê
- Trilhas em rascunho só aparecem para quem edita conteúdo. Trilhas publicadas aparecem para toda a equipe.
- Prova: o gabarito fica numa tabela que só editores leem. Quem faz a prova recebe as questões sem gabarito, e a correção é feita no servidor. Toda tentativa fica registrada, e a aprovação depende da nota mínima definida.
- Trilha concluída = todas as aulas marcadas e, se houver prova, aprovação. Atribuir uma trilha avisa a pessoa.

## 65. Avaliações de desempenho
- Notas de 1 a 5 por critério, com média calculada no banco. Ninguém avalia a si mesmo.
- O avaliado só vê a avaliação depois de compartilhada (e é avisado), e pode apenas registrar ciência e comentário.

## 66. Documentos
- Ficam no bucket privado `hr-documents`, no caminho `org/colaborador/arquivo`, conferido no banco. A leitura é autorizada documento a documento: `equipe.dados_pessoais`; ou gestão, se o documento não for confidencial; ou o titular, se estiver liberado para ele. Os links de download valem 60 segundos.
- Atestado, advertência, identificação e desligamento são sempre confidenciais. Só quem tem `equipe.dados_pessoais` exclui documentos.

## 67. Comunicados
- Público: toda a equipe, cargos ou uma unidade. Rascunhos são visíveis só para a gestão. Publicar notifica o público. A leitura obrigatória registra a ciência com data, e a gestão vê os totais.

## 68. Checklists operacionais
- Modelos agendados geram a execução do dia uma única vez, ao abrir a tela ou pelo cron diário. Modelos sob demanda são iniciados por alguém.
- Executa o responsável ou a gestão. Sem responsável, qualquer pessoa da equipe executa. Os itens seguem o modelo, e cada item marcado registra autor e horário.
- Concluir exige todos os itens obrigatórios. "Não realizado" exige motivo. Um checklist encerrado só é reaberto pela gestão. Fica atrasado quando passa do horário-limite sem ser concluído.

## 69. E-commerce: plataforma e conexão
- A loja virtual roda na Tray. A conexão exige um aplicativo liberado pela Tray (`consumer_key` e `consumer_secret`), configurado no servidor. Sem ele, a tela de Integrações mostra os passos e nenhum botão de conexão.
- Os tokens ficam só no servidor e são renovados automaticamente. Se a renovação falhar, a conexão vira "expirada" e é preciso autorizar de novo.
- Só quem tem `ecommerce.integracoes` (editar) conecta, sincroniza, publica ou desconecta. Desconectar apaga os tokens e mantém os dados já sincronizados.

## 70. Anúncios e conteúdo
- Um anúncio agrupa variações (produtos do estoque) de um modelo. Um produto pertence a no máximo um anúncio.
- **Nada além do cadastro:** o assistente usa só os fatos cadastrados. Frases com tecido, composição, medidas, peso ou percentuais sem fonte são removidas. Características precisam citar a chave do fato de origem e repetir o seu conteúdo. Relacionados só podem vir do catálogo.
- Sugestões não alteram o anúncio: a pessoa escolhe os campos a aplicar. A tela de Descrições aponta textos com informação técnica para conferir na etiqueta.
- Limites de SEO: título até 60 caracteres (máximo de 70 no banco), meta description de 70 a 155 (máximo de 160), URL sem acentos e única.

## 71. Fotos de produto
- Padrão: 1000×1000 px, JPEG, fundo branco, nome `modelo-cor-NN.jpg`. O servidor lê as dimensões e recusa fora do padrão. Cada anúncio tem uma capa.
- Fotos ficam em armazenamento privado. Ao publicar na Tray, a loja recebe links temporários (15 minutos) para baixar até 6 fotos no padrão.

## 72. Pedidos online e estoque
- Os pedidos vêm da Tray (sincronização e notificações) e não são editados aqui, exceto custo real do frete e rastreio.
- Grupos de status configuráveis: pago, enviado e cancelado. Fora deles, o pedido fica como "aguardando" (status com "AGUARDANDO") ou "outro".
- Com a unidade de estoque da loja virtual definida: o pedido pago/enviado baixa o estoque uma única vez, e o cancelamento depois da baixa estorna. Sem unidade definida, nada é movimentado.
- Vínculo dos itens com o estoque: variação da Tray, depois produto da Tray, depois SKU ou código de barras. Itens sem vínculo não movimentam estoque e aparecem como alerta.
- Depois que o estoque foi baixado, os itens do pedido não são substituídos por sincronizações seguintes.

## 73. Estoque publicado
- Valor publicado = saldo da unidade configurada − reserva de segurança, nunca negativo. Só são enviadas as variações cujo valor mudou desde o último envio. O envio é manual, ou diário se a opção estiver ligada.

## 74. Indicadores do e-commerce
- Faturamento, pedidos e ticket médio: pedidos nos grupos pago e enviado, pela data do pedido.
- Conversão = pedidos pagos nos dias com sessões registradas ÷ sessões registradas. A Tray não fornece tráfego; sem sessões registradas, a conversão não é calculada.
- Abandono = carrinhos sem pedido após N horas (padrão 24) ÷ (abandonados + convertidos), pelo primeiro registro do carrinho.
- Rentabilidade = receita − custo dos produtos (do pedido ou do cadastro) − custo real do frete − taxas estimadas. Fica marcada como parcial quando falta algum custo.

## 75. Cupons
- Códigos com 3 a 30 caracteres (letras, números, `-` e `_`). Percentual até 100%. A validade final não pode ser anterior à inicial.
- Publicar cria ou atualiza o cupom na Tray. Restrições por produto, categoria ou cliente ficam no painel da Tray. Os usos contam os pedidos pagos com o código.

## 76. Biblioteca: permissões efetivas
- Ver a Biblioteca exige a permissão `biblioteca`. Pasta restrita: só proprietários, quem tem `biblioteca.gestao`, quem criou a pasta e os perfis ou pessoas liberados. A restrição vale para todas as subpastas; se houver mais de uma pasta restrita no caminho, a pessoa precisa ser liberada em todas.
- Arquivo privado: além do acesso à pasta, só o responsável, as pessoas escolhidas, proprietários e a gestão.
- A regra é aplicada pelo banco e pela política do armazenamento. Uma URL de arquivo sem permissão não abre.
- Criar exige `biblioteca` (criar). Editar exige `biblioteca` (editar) ou ser o responsável. Excluir exige `biblioteca` (excluir). Alterar a privacidade de um arquivo: o responsável ou a gestão. Alterar as permissões de uma pasta: quem a criou ou a gestão.
- Uma pasta não pode ficar dentro dela mesma, e só pode ser excluída vazia.

## 77. Biblioteca: versões e histórico
- Cada envio cria uma nova versão numerada, e a última fica como atual. Restaurar uma versão anterior a torna atual sem apagar nenhuma. Versões não são editadas nem excluídas individualmente; somem só com a exclusão do arquivo.
- O histórico é gravado pelo banco e registra: envio, edição (campos alterados), nova versão, restauração, movimentação, arquivamento, reativação, exclusão, mudança de permissão, download e visualização.
- Tipos bloqueados: executáveis, scripts e HTML. SVG é aceito só para download. O limite é de 100 MB por arquivo.

## 78. Google Drive
- O vínculo é preparado (identificadores em pastas e arquivos), mas não está ativo. Quando for ativado, usará o escopo `drive.file` e manterá as permissões definidas aqui.

## 79. Espaço dos Sócios: acesso
- Entra quem é proprietário ativo **e** sócio autorizado. A matriz de permissões (incluindo exceções por pessoa) não concede acesso.
- Só um sócio autorizado autoriza ou revoga; só proprietários podem ser autorizados; o último sócio autorizado não pode ser revogado. Deixar de ser proprietário ou ser desativado corta o acesso, sem precisar revogar.
- Na criação de uma empresa, o primeiro proprietário vira sócio autorizado.
- Todas as leituras e escritas passam pelo banco (RLS e funções com checagem). Alterações e autorizações ficam na auditoria do módulo, visível só aos sócios.

## 80. Movimentações dos sócios
- Tipos: aporte e empréstimo do sócio à empresa (entradas); retirada, pró-labore, distribuição de lucros e devolução de empréstimo (saídas).
- Nunca entram no resultado operacional. O pró-labore é despesa no DRE contábil; no painel, o resultado operacional é mostrado antes dele e, separadamente, depois dele.
- Lançar no Financeiro cria o título em categoria própria (Aporte de sócios e Empréstimo de sócios → captação; Retirada e Distribuição → retirada de sócios; Devolução → amortização; Pró-labore → despesa fixa marcada como pró-labore).
- Movimentação com título vinculado só é corrigida ou cancelada pelo Financeiro; aqui não pode ser excluída.
- A soma das participações dos sócios ativos não passa de 100%.

## 81. Painel dos Sócios: cálculos
- Faturamento consolidado = vendas concluídas da loja (data da venda) − devoluções (data da devolução) + pedidos online pagos ou enviados (data do pedido).
- Resultado operacional = resultado operacional do DRE por competência + pró-labore + resultado dos pedidos online (receita − custo dos itens − frete real − taxas estimadas).
- Resultado líquido = resultado líquido do DRE + resultado dos pedidos online.
- Patrimônio líquido cadastrado = caixa (saldo das contas ativas) + contas a receber em aberto + estoque a custo + bens ativos − contas a pagar em aberto. Não é valuation.
- Capital de giro = caixa + recebíveis com vencimento em até 12 meses + estoque a custo − contas a pagar com vencimento em até 12 meses.
- Endividamento = saldo em aberto de títulos de dívidas e renegociações; o percentual compara todas as obrigações com o total de ativos.
- Investimentos = títulos em categorias do grupo investimento, por competência.

## 82. Planejamento estratégico
- Metas anuais começam em 1º de janeiro; trimestrais, no primeiro dia do trimestre; mensais, no dia 1. O realizado de metas em curso é parcial até hoje.
- Metas de faturamento, resultado operacional, margem operacional, ticket médio e pedidos online são calculadas com as regras do §81; "Outra" usa valor manual.
- Indicadores automáticos mostram os 3 meses fechados e o mês atual; capital de giro e endividamento mostram a posição de hoje. A cor compara com a meta conforme "melhor quando maior/menor".
- Planos de ação concluídos ficam com 100% de progresso; atrasado = em aberto com prazo vencido.

## 83. Plano de crescimento
- Etapas configuráveis; padrão de R$ 50 mil, 75 mil, 100 mil, 150 mil, 200 mil e 300 mil mensais.
- Faturamento comparado = média dos 3 últimos meses fechados. Margem, atendimentos e marketing = último mês fechado. Estoque, capital de giro e equipe ativa = hoje.
- Atendimentos = vendas da loja + pedidos online + conversas de WhatsApp abertas no mês. Marketing = títulos nas categorias marcadas como marketing.
- Progresso = média dos indicadores com meta, cada um limitado a 100%. Gargalo = o indicador com meta mais distante. Projeção = crescimento mensal composto dos últimos 6 meses.

## 84. Diário de decisões
- Só pode ser avaliada (acertou, parcial, não deu certo) com o resultado efetivo descrito. A data da avaliação é registrada automaticamente; voltar para pendente a apaga.
- O prazo de avaliação não pode ser anterior à decisão. Decisões pendentes com prazo vencido aparecem no painel.

## 85. Simuladores de expansão
- Cada simulação guarda as premissas dos três cenários (pessimista, base e otimista); valores ausentes ou inválidos voltam ao padrão e negativos viram zero.
- Mês 0 = investimento com capital próprio; parcelas pela tabela Price a partir do mês seguinte à carência (juros capitalizados na carência); receitas crescem linearmente até o fim da rampa.
- Payback = primeiro mês a partir do qual o caixa acumulado não volta a ficar negativo. ROI = acumulado no fim do horizonte ÷ maior capital empatado.
- Estoque: o encalhe é liquidado a custo; a venda se distribui igualmente pelos meses de giro.
- Financiamento: comprometimento = parcela ÷ geração de caixa; valor máximo = valor presente da parcela-limite (geração × limite %).
- São estimativas a partir das premissas digitadas, não previsões nem recomendação.

## 86. Inteligência Bambolê: acesso e dados
- Usar a IA exige a permissão `ia`. Conselho: `ia.conselho`. Relatórios: `ia.relatorios`. Editar a memória e ver itens restritos: `ia.memoria`. Configurações e registro de uso de todos: `ia.configuracoes`.
- Os dados enviados à IA são lidos com a sessão de quem pergunta; o que o perfil não pode ver não é lido. O pacote Sócios só funciona para sócios autorizados.
- Antes do envio removem-se telefones, e-mails, documentos, endereços, redes sociais, datas de nascimento, salários, ids e segredos; nomes de clientes viram primeiro nome e inicial.
- Conversas e análises do conselho são privadas de quem as fez, porque foram montadas com as permissões dessa pessoa.

## 87. Inteligência Bambolê: regras de resposta
- Nunca inventar dados. Afirmações marcadas como Fato, Estimativa (com a conta), Hipótese ou Recomendação, com fonte e data.
- A IA não paga, compra, publica, envia mensagens nem altera cadastros. Recomendações viram tarefa somente depois que a pessoa revisa e marca a confirmação.
- Postura de consultor: aponta riscos, questiona premissas e propõe alternativas; não concorda automaticamente com os proprietários.
- Roteamento do assistente por regras de palavras-chave; sem correspondência, responde o CEO Estratégico. No máximo 5 pacotes de dados por pergunta (7 no conselho).

## 88. Custos e limites
- Antes de cada chamada: IA ativa, gasto do mês abaixo do orçamento e consultas da pessoa no dia abaixo do limite. Bloqueios ficam registrados.
- Custo estimado = tokens de entrada × preço de entrada + tokens de saída × preço de saída (por milhão de tokens, configuráveis).
- Toda chamada de IA da plataforma (assistente, especialistas, conselho, relatórios e IA dos módulos) segue essas regras e é registrada.

## 89. Alertas proativos
- Calculados por regras (sem IA) diariamente às 07h e sob demanda. Um alerta por regra; reaparece quando a condição volta; resolve-se sozinho quando ela some. "Ignorado" vale até a condição desaparecer.
- Caixa: menor saldo projetado em 30 dias (saldo atual + títulos em aberto por vencimento; vencidos contam hoje) abaixo do caixa mínimo. Crítico se negativo.
- Fornecedores vencidos: contas a pagar ligadas a fornecedor ou pedido de compra, vencidas. Crítico com mais de 7 dias.
- Compras acima do orçamento: pedidos do mês (exceto rascunho e cancelado) acima do orçamento de compras do mês.
- Queda de faturamento: últimos 7 dias abaixo da média semanal das 4 semanas anteriores pelo percentual configurado. Meta em risco (a partir do dia 8): projeção pelos dias de funcionamento abaixo de 90% da meta.
- Margem reduzida: margem bruta dos últimos 30 dias (itens com custo) abaixo da mínima.
- Estoque parado: produto ativo com saldo e sem venda há mais dias que o limite da empresa. Insuficiente: vendeu 2 ou mais peças em 30 dias e está zerado ou abaixo do mínimo.
- Clientes inativos: última compra entre o limite configurado e 540 dias. Campanhas próximas: início dentro da antecedência configurada; atenção se ainda em ideia ou planejamento a 7 dias do início.
- Tarefas atrasadas: prazo vencido e não concluídas. Recebimentos divergentes: baixas a menor em 30 dias e recebíveis de cartão/Pix vencidos há mais de 2 dias.

## 90. Relatórios executivos
- Diário: dia de referência; meta do dia = (meta do mês − realizado até ontem) ÷ dias de funcionamento restantes, incluindo hoje (dias da semana da empresa menos fechamentos do calendário).
- Semanal: semana anterior completa, de segunda a domingo, comparada com a semana anterior a ela.
- Faturamento = vendas concluídas da loja − devoluções + pedidos online pagos ou enviados.
- Um relatório por tipo e período; gerar de novo substitui. Sem chave ou sem orçamento, o relatório sai só com os números.
- Aviso de relatório pronto: destinatários configurados que tenham `ia.relatorios`; sem lista, os proprietários.

## 91. Memória empresarial
- A IA usa só registros ativos e dentro da validade, das categorias ligadas ao especialista. Registros restritos só são vistos e usados para quem tem `ia.memoria`.
- Cada alteração registra quem e quando, e fica na auditoria geral.

## 92. Central de integrações: estados e acesso
- Ver e configurar integrações exige a permissão `integracoes` (administradores e proprietários). A conciliação de cartões usa as permissões do Financeiro; as métricas de Instagram, Meta Ads e Canva, as do Marketing.
- Estados: não configurada, aguardando primeira comunicação, conectada, com erro e desativada. "Conectada" só é gravada pelo servidor após resposta válida da plataforma. Integrações por arquivo nunca aparecem como conectadas.
- Desconectar apaga as credenciais e limpa o estado; os dados já sincronizados permanecem. Desativar suspende sincronizações sem apagar credenciais; reativar verifica de novo.

## 93. Credenciais
- Pede-se só o necessário para cada conexão (catálogo em `src/lib/integrations/catalog.ts`). Credenciais do aplicativo ficam em variáveis de ambiente; as da empresa, cifradas (AES-256-GCM) em `integration_secrets`, que nenhum usuário lê.
- Sem `INTEGRATIONS_ENCRYPTION_KEY` o servidor recusa salvar credenciais. Campos vazios mantêm o valor salvo. Depois de salvar, a conexão é testada na hora.

## 94. Webhooks
- Entrada (ERP e n8n): cabeçalhos `x-bambole-org`, `x-bambole-timestamp`, `x-bambole-signature` (sha256= HMAC de `timestamp.corpo`) e chave de idempotência. Requisições com mais de 5 minutos de diferença são recusadas. Corpo até 2 MB.
- Eventos aceitos: `vendas.importar`, `produtos.importar`, `clientes.importar` e `tarefa.criar`. Executam com as permissões de quem gerou a chave; se essa pessoa saiu da empresa ou perdeu a permissão, o evento é recusado e registrado.
- A mesma chave de idempotência não é processada duas vezes: o reenvio devolve o resultado anterior.
- Saída (n8n): alerta aberto, relatório pronto, sincronização concluída, sincronização com falha e teste, com o cabeçalho `X-Bambole-Token` e assinatura.

## 95. Sincronização, duplicidades e recuperação
- Manual (Sincronizar agora) ou automática (cron das 07h e `/api/integracoes/tick`). Só sincroniza o que estiver conectado e com a automática ligada.
- Meta Ads: reprocessa os 3 dias anteriores ao último sincronizado (atribuição), primeira carga de 37 dias; upsert por campanha e dia. Instagram: publicações novas e métricas das publicações dos últimos 30 dias; token renovado a cada 30 dias. Google Calendar: syncToken; token inválido gera sincronização completa; eventos importados ficam privados de quem conectou; eventos enviados pela plataforma não voltam como importados.
- Falhas transitórias (408, 425, 429, 5xx, rede): até 3 tentativas com espera crescente (máximo de 30 s) respeitando Retry-After. Sincronização automática com falha: novas tentativas em 15 min, 1 h, 6 h e 24 h; depois fica com erro aguardando ação manual. Credencial recusada não é repetida.

## 96. Importação assistida
- Bancos: OFX (SGML ou XML). Chave da linha = FITID do banco; sem FITID, data + valor + descrição + ocorrência. Valores zero são ignorados. Linhas já importadas aparecem riscadas e não são gravadas.
- Operadoras de cartão: CSV ou XLSX do portal. Data de pagamento e valor líquido são obrigatórios (o líquido pode ser calculado por bruto − taxa). Estornos e valores negativos ficam de fora. Chave = NSU + autorização + data da venda + parcela (ou datas e valores, com contagem de ocorrências).
- ERP: planilhas pelos assistentes de Vendas, Produtos e Clientes (já existentes) ou eventos assinados.

## 97. Conciliação de cartões
- Uma liquidação casa com um recebível de cartão/Pix em aberto com vencimento até 2 dias antes ou depois do pagamento, da mesma operadora (quando o título tem operadora) e com valor em aberto igual ao líquido, ao bruto ou ao bruto − taxa (tolerância de R$ 0,05). Cada recebível casa com uma única liquidação.
- Conciliado: valor em aberto igual ao líquido. Divergente: casou pelo bruto, mas o líquido difere (diferença registrada). Sem correspondência: nenhum recebível compatível.
- A baixa só acontece com confirmação: data e valor líquido pagos; diferença a menor fica registrada como divergência; recebido a maior não é baixado automaticamente.

## 98. Exportação e geração de imagens
- Google Drive: exporta vendas do mês, produtos com estoque e lançamentos do mês, como CSV, numa pasta criada pela plataforma; exige permissão de exportação do módulo correspondente. Nada é sobrescrito.
- Imagens (OpenAI): descrição de 10 a 2.000 caracteres; resultado só para download; não usar para pessoas reais, crianças identificáveis ou como foto de produto.

## 99. Acesso à plataforma
- O cadastro público fica fechado: colaboradores entram por convite. A criação de nova empresa depois da primeira exige `platform_settings.allow_org_creation = true` (ajuste manual pelo administrador técnico).
- Nenhuma função do banco é executável sem login. Rotinas automáticas (cron, webhooks) usam o service role no servidor.
- Avaliações de desempenho não mudam de colaborador depois de criadas.

## 100. Conta das vendas à vista
- Venda em dinheiro entra na conta do tipo **caixa** (a da unidade, se houver). PIX, transferência e débito liquidado entram na primeira conta **banco/carteira digital** ativa. Cartão de crédito segue a conta da adquirente.
- Estorno de cancelamento e reembolso de devolução saem pela mesma conta em que o dinheiro da venda entrou.
- Lançamentos avulsos não recebem conta automática: quem lança escolhe.
- Pedidos do e-commerce ainda não geram títulos (ver ROADMAP, Fase 5f).

## 101. Registro de uso da IA
- Só o servidor registra consumo e custo da IA. Sem `SUPABASE_SERVICE_ROLE_KEY`, as chamadas não são registradas (o erro aparece no log do servidor).

## 102. Cashback
- Regras da Bambolê (decididas em 03/12/2026): **5%** sobre o valor pago, **validade de 30 dias**, uso de **no máximo 30%** de cada nova compra, **só na loja física**. Configuração em Clientes › Fidelidade; vale só depois da ativação por um proprietário.
- Gera cashback toda venda concluída com cliente identificado, sobre `subtotal − desconto − vale-troca`. O cashback usado faz parte do desconto, então **a parte paga com cashback não gera cashback**.
- O uso acontece só no registro da venda, com cliente selecionado; limite = menor entre o saldo e `max_redeem_pct` de (subtotal − desconto manual). Não existe mais uso avulso pela ficha do cliente.
- Contabilidade: cashback usado = desconto concedido (aparece em "Descontos" na DRE); o financeiro registra só o valor efetivamente recebido. O saldo em aberto é um passivo com clientes, exibido em Fidelidade.
- Saldo por lotes: cada crédito vence na própria data; usos consomem primeiro o crédito que vence antes.
- Cancelamento: estorna o cashback ganho e devolve o usado, com nova validade (30 dias). Devolução parcial: estorno e devolução proporcionais ao valor devolvido sobre o valor pago.
- Avisos de vencimento: o botão abre o WhatsApp com a mensagem pronta; quem envia é a pessoa. A tela sinaliza clientes sem consentimento de marketing.

## 103. App instalável
- O app instalado é o mesmo sistema web: mesmas permissões, mesma sessão, atualizações automáticas.
- Funciona só com internet. Nada da empresa fica guardado no aparelho; sem conexão aparece a tela "Sem conexão".
- No iPhone/iPad a instalação é feita pelo Safari (Compartilhar › Adicionar à Tela de Início).

## 105. Importação do histórico financeiro
- Em Financeiro › Importar histórico (permissão Financeiro › Importação de planilhas). Saídas viram contas a pagar; entradas, contas a receber.
- Linha com `pago_em` (ou `data_pagamento`, `recebido_em`, `data_recebimento`) entra **liquidada** naquela data, com o pagamento lançado na conta da coluna `conta` (pelo nome) ou na conta escolhida na tela. Sem essa data, entra em aberto, como qualquer título.
- Vencimento é opcional quando há data de pagamento (vale a data do pagamento). Competência: coluna `competencia` ou, se vazia, o vencimento.
- Categorias, fornecedores e contas são associados pelo nome exato já cadastrado; nome não encontrado fica vazio (sem categoria/sem fornecedor).
- `forma_pagamento` aceita dinheiro, pix, débito, crédito, boleto, transferência, crediário e outro; outra palavra é erro na prévia.
- Deduplicação: cada linha tem uma chave (tipo, vencimento, valor, descrição, documento, favorecido e data de pagamento); reimportar não duplica.
- Para os saldos baterem com o banco, o saldo inicial de cada conta precisa ser o do dia em que o histórico começa. Vendas já registradas no Comercial não devem ser importadas de novo como entradas.

## 106. Permutas das influencers
- Cada mês da influencer é um **pacote** (parceria do tipo permuta) com início, fim e valor da permuta em produtos.
- **Divulgação** = entrega registrada com a data em que foi feita e o que foi divulgado; exige a data.
- **Retirada** = produtos que ela levou, em valor; desconta do pacote. **Crédito extra** soma ao saldo (ex.: bônus combinado).
- **Saldo geral** = soma das permutas dos pacotes fechados/em entrega/concluídos + créditos extras − retiradas. Positivo: crédito dela com a loja. Negativo: retirou mais do que a permuta e está devendo à loja. O saldo de cada pacote considera só as retiradas ligadas a ele.
- Pacotes em negociação ou cancelados não geram crédito.
- **Importação do histórico (v0.20.0):** planilha com `influencer`, `tipo` (pacote, divulgacao, retirada, credito), `data` (início no pacote), `fim`, `valor`, `descricao`, `formato`, `link`. Pacotes entram primeiro; divulgações exigem um pacote da influencer cobrindo a data; retiradas e créditos são ligados ao pacote da data, se houver. Influencer nova é criada pelo nome (sem diferenciar maiúsculas). Cada linha tem chave única: reimportar não duplica.
