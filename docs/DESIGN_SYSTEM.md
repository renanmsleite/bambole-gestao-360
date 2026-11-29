# Design System — Bambolê - Gestão 360°

Referências: Linear, Notion, Stripe Dashboard, Shopify Admin, Apple. Profissional, minimalista, sem aparência infantil, sem emojis decorativos, sem gradientes desnecessários.

## Tokens (src/app/globals.css)

| Token | Claro | Escuro | Uso |
|---|---|---|---|
| background | #F8F5EF (off-white da marca) | #14110E | fundo |
| surface | #FFFDF9 | #1E1915 | cards, tabelas |
| foreground | #2A211C | #F3EDE4 | texto |
| muted / subtle | #7A6A60 / #A39488 | #A89B8F / #7C7066 | texto secundário |
| primary | #695044 (marrom da marca) | #E3C77A | ações principais |
| accent | #F4E5AC (manteiga) | #3A3021 | destaques suaves, seleção |
| ring | #D2A748 (mostarda) | #D2A748 | foco |
| rose / aqua | #DDB9B7 / #A9CECC | — | superfícies e ilustração |
| success / warning / danger / info | reservados para estado, sempre com ícone + texto |

Tipografia: Geist Sans (interface) e Geist Mono (código). Números com `tabular-nums`. Raios 6/8/12 px.

## Paleta de gráficos (validada)

Os pastéis da marca não atingem contraste mínimo (3:1) nem separação para daltonismo quando usados como marcas de dados. Por isso os gráficos usam derivados saturados dos mesmos tons, validados com o script do skill de visualização (luminosidade, croma, separação CVD ≥ 8 ΔE, visão normal ≥ 15 ΔE e contraste ≥ 3:1):

| Slot | Claro (superfície #FFFDF9) | Escuro (superfície #1E1915) | Origem |
|---|---|---|---|
| chart-1 | #A9541F | #C26E35 | marrom quente |
| chart-2 | #00897D | #16A090 | aqua |
| chart-3 | #B07D00 | #C49425 | mostarda |
| chart-4 | #5B5FC7 | #787CDC | complementar |
| chart-5 | #B8506A | #CC6688 | rosa |

Resultado: todos os checks passam nos dois modos.

Regras: ordem fixa das cores (nunca ciclar), um único eixo Y por gráfico, marcas finas (linhas 2 px, barras com ponta arredondada de 4 px), legenda sempre que houver 2+ séries, tooltip em todos os gráficos, rankings limitados a 8 itens ("Outros" agrega o restante).

## Componentes (src/components/ui)

Button, Card, Input/Textarea/NativeSelect/Field/Label, Badge, Dialog (centro ou lateral), ConfirmAction (obrigatório em ações críticas), Dropdown, Popover, Switch, Skeleton, EmptyState, PageHeader, DataTable (pesquisa, ordenação, paginação, exportação CSV pt-BR), SubmitButton/FormMessage.

## Padrões de tela

- Estados de carregamento (`loading.tsx` com skeleton), erro (`error.tsx`) e vazio (EmptyState com orientação de preenchimento) em toda página.
- Indicador sem permissão mostra "Sem permissão" (cadeado), nunca zero.
- Ações destrutivas sempre com confirmação descrevendo a consequência.
- Formulários: rótulo visível, erro por campo, foco visível em mostarda.
