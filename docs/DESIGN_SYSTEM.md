# Design System — Bambolê - Gestão 360°

Referências: Linear, Notion, Stripe Dashboard, Shopify Admin, Apple. Profissional, minimalista, sem aparência infantil, sem emojis decorativos, sem gradientes desnecessários.

## Tokens (src/app/globals.css)

| Token | Claro | Escuro | Uso |
|---|---|---|---|
| background | #FBF6EE | #14110E | fundo |
| surface | #FFFDF9 | #1E1915 | cards, tabelas |
| foreground | #49372D | #F3EDE4 | texto |
| muted / subtle | #7C6A5F / #8A7768 | #A89B8F / #7C7066 | texto secundário |
| primary | #805D43 | #E3C77A | ações principais |
| accent | #FBE5B8 (manteiga) | #3A3021 | destaques suaves, seleção |
| ring | #AA7C43 | #D2A748 | foco |
| rose / aqua | #ED8FA3 / #94B6BA | — | superfícies e ilustração |
| success / warning / danger / info | reservados para estado, sempre com ícone + texto |

Tipografia: Montserrat (interface) e Geist Mono (código). Números com `tabular-nums`. Raios 6/9/13 px.

## Paleta de gráficos

As cores seguem a direção visual do proprietário: aqua na série principal, mostarda na comparação. O aqua fica perto de 3:1 sobre o cartão; a mostarda fica abaixo disso, por isso a comparação usa também linha tracejada, legenda e valores no tooltip. Nunca diferencie séries só pela cor.

| Slot | Claro (superfície #FFFDF9) | Escuro (superfície #1E1915) | Origem |
|---|---|---|---|
| chart-1 | #6A999E | #86B4B9 | aqua: série principal |
| chart-2 | #D6A45B | #D6A45B | mostarda: comparação (linha tracejada) |
| chart-3 | #9D785E | #C49425 | marrom / mostarda |
| chart-4 | #7C7FB8 | #787CDC | complementar |
| chart-5 | #C9627C | #CC6688 | rosa |

Regras: ordem fixa das cores (nunca ciclar), um único eixo Y por gráfico, marcas finas (linhas 2 px, barras com ponta arredondada de 4 px), legenda sempre que houver 2+ séries, tooltip em todos os gráficos, rankings limitados a 8 itens ("Outros" agrega o restante).

## Componentes (src/components/ui)

Button, Card, Input/Textarea/NativeSelect/Field/Label, Badge, Dialog (centro ou lateral), ConfirmAction (obrigatório em ações críticas), Dropdown, Popover, Switch, Skeleton, EmptyState, PageHeader, DataTable (pesquisa, ordenação, paginação, exportação CSV pt-BR), SubmitButton/FormMessage.

## Padrões de tela

- Estados de carregamento (`loading.tsx` com skeleton), erro (`error.tsx`) e vazio (EmptyState com orientação de preenchimento) em toda página.
- Indicador sem permissão mostra "Sem permissão" (cadeado), nunca zero.
- Ações destrutivas sempre com confirmação descrevendo a consequência.
- Formulários: rótulo visível, erro por campo, foco visível em mostarda.
