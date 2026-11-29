# CHANGELOG.md

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/). Versionamento semântico.

## [0.1.0] — 29/11/2026 — Fundação

### Adicionado
- Projeto Next.js 16 (App Router, TypeScript estrito, Tailwind 4, `proxy.ts` de sessão).
- Banco Supabase em 5 migrations: núcleo multiempresa/multiunidade, tabelas de negócio, auditoria, RLS, RPCs e Storage.
- Perfis Proprietário, Administrador, Financeiro, Marketing, Vendedor e Colaborador, com matriz por módulo/funcionalidade e exceções individuais; regras de governança no banco.
- Autenticação: login, cadastro com aceite LGPD, recuperação e redefinição de senha, convite por e-mail, onboarding da empresa.
- Layout: barra lateral recolhível (16 módulos, filtrada por permissão), menu móvel, busca global (Ctrl K), seletor de período, seletor de unidade, notificações, cadastro rápido, acesso à IA, perfil com troca de tema e de empresa.
- Central de Comando: faturamento hoje/semana/mês/ano/período, meta com ritmo, meta diária e projeção, ticket médio, clientes ativos, saldo, contas a pagar/receber, recebíveis de cartão, dívidas em atraso, resultado operacional, estoque, campanhas, vendedores, tarefas prioritárias, próximos vencimentos com baixa, alertas estratégicos e gráficos (meta, vendas por dia, 12 meses, fluxo de caixa, canal, marca).
- Venda integrada ao financeiro (recebíveis por forma de pagamento, parcelas e taxas de cartão).
- Configurações: empresa, parâmetros operacionais, unidades, metas, canais e marcas, contas e saldos, usuários, permissões, auditoria (com exportação), sobre/roadmap.
- Inteligência Bambolê via Claude API (servidor), restrita aos dados visíveis ao usuário.
- Design system com tokens claro/escuro e paleta de gráficos validada para contraste e daltonismo.
- Testes: 23 de banco (PGlite com migrations reais) e 17 unitários.
- Documentação: README, PROJECT, DATABASE, BUSINESS_RULES, ROADMAP, CHANGELOG, docs/DESIGN_SYSTEM.
