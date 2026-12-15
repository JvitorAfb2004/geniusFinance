# Feature Map — GeniusHub / Genius Finance

Mapa rápido de módulos, rotas, comandos e seletores de UI. Atualize este arquivo
sempre que a estrutura mudar no mesmo PR.

## Stack e execução

- **Runtime:** Node.js (VPS). Build: `npm run build` → `build/server/index.js`.
- **Produção:** `npm run start` (`react-router-serve`). O `.env` é carregado por
  `app/db/index.server.ts` via `dotenv/config`.
- **Banco:** PostgreSQL + Drizzle ORM (`app/db/schema/*`). Schema aplicado com
  `npm run db:migrate` (migrações em `drizzle/`); `npx drizzle-kit push` apenas
  para desenvolvimento local.
- **Auth:** e-mail/senha com hash bcrypt; sessão em cookie HttpOnly (`__session`).
  Não há Firebase.

### Comandos

| Comando | O que faz |
|---|---|
| `npm run setup` | Setup idempotente: valida Node/.env, instala deps e aplica o schema. |
| `npm run dev` | Dev server em `http://localhost:3000`. |
| `npm run build` | Build de produção (client + SSR Node). |
| `npm run start` | Sobe o build de produção. |
| `npm run lint` | `tsc --noEmit`. |
| `npm test` | Vitest (unitários). |
| `npm run db:migrate` | Aplica migrações SQL pendentes (produção/CI). |
| `npx playwright test` | E2E + Axe (Playwright/Chromium; sobe build de produção). |
| `npx drizzle-kit push` | Aplica o schema direto no `DATABASE_URL` (dev). |

## Estrutura

```
app/
  db/schema/        tabelas Drizzle (users, accounts, transactions, planning, operations, misc)
  services/         acesso a dados e integrações server-only (*.server.ts)
  routes/           rotas React Router (loaders/actions + páginas)
  components/       UI (views, modais, tabelas)
  hooks/useFinance.tsx  provider global: snapshot do escopo ativo + mutações via /api/finance
  components/Toast.tsx  feedback global (sucesso/erro/info) com role=alert/status
  lib/              utilitários puros (datas, DRE, cálculo, validação, upload)
  types.ts          contratos de domínio compartilhados
scripts/            setup e testes auxiliares
tests/e2e/          Playwright
uploads/            anexos (gitignored, runtime Node/VPS)
```

## Rotas

### Públicas
| Rota | Arquivo | Função |
|---|---|---|
| `/` | `routes/_index.tsx` | Redireciona para `/login` (ou `/dashboard` se autenticado). |
| `/login` | `routes/login.tsx` | Login/registro (e-mail + senha), "Lembrar conta" e "Esqueci minha senha". |
| `/forgot-password` | `routes/forgot-password.tsx` | Solicita link de redefinição de senha por e-mail. |
| `/reset-password` | `routes/reset-password.tsx` | Define nova senha com token (1h, uso único). |
| `/logout` | `routes/logout.ts` | Destrói a sessão e volta ao login. |
| `/validar/:code` | `routes/validar.$code.tsx` | Validação pública de documento (QR). |

### App (protegidas, `_app.tsx`)
`/dashboard`, `/transactions`, `/cash-calendar`, `/monthly-closing`,
`/fixed-monthly`, `/dre`, `/budget`, `/spending-limits`, `/sales`, `/goals`,
`/financial-services`, `/partners`, `/reports`, `/templates`, `/settings`,
`/subscription`, `/admin/plans`, `/admin/subscriptions`, `/admin/reports`.
(Módulos Comercial/Leads, Projetos, Tipos de Serviço e Reportar Problema foram removidos da UI.)

Arquivos correspondentes: `app/routes/_app.<nome>.tsx` (admin em
`_app.admin.<nome>.tsx`). O registro canônico é `app/routes.ts`.

### API
| Rota | Arquivo | Função |
|---|---|---|
| `GET/POST /api/finance` | `routes/api.finance.ts` | Bootstrap do escopo + CRUD genérico de todas as entidades financeiras, tarefas, contas/convites, fechamentos. |
| `GET /api/realtime` | `routes/api.realtime.ts` | SSE autenticado do escopo ativo; recebe `change` via PostgreSQL LISTEN/NOTIFY (`finance_changes`) e mantém as telas atualizadas em tempo real. |
| `GET/POST/DELETE /api/attachments` | `routes/api.attachments.ts` | Upload/listagem/download/remoção de anexos em `uploads/`. |
| `POST /api/switch-scope` | `routes/api/switch-scope.ts` | Persiste o escopo ativo na sessão. |
| `/api/reports` | `routes/api/reports.ts` | Reports de bug/feedback. |
| `/api/sub/*` | `routes/api/sub.*.ts` | Assinatura (status, criação, cancelamento, PIX). |
| `/api/admin/*` | `routes/api/admin.*.ts` | Planos, assinaturas, reports, permissões. |
| `/api/ai/agent`, `/api/ai/agent-confirm` | `routes/api/ai.*.ts` | Agente financeiro (DeepSeek + propostas). |
| `/api/webhooks/abacate` | `routes/api/webhooks.abacate.ts` | Webhook de pagamento. |

## Camada de dados

- `app/services/finance-repo.server.ts` — CRUD genérico escopado por `account_id`,
  recorrências, fechamento mensal, kanban, contas/convites e comissões.
- `app/services/finance-db.server.ts` — consultas base (transações, categorias,
  resumo do dashboard, contas do usuário).
- `app/services/attachments.server.ts` — persistência de arquivos em `uploads/`.
- `app/services/subscription-store.server.ts` — assinaturas/billing/webhooks.
- `app/services/finance-agent.server.ts` — leitura/escrita do agente financeiro.
- `app/services/realtime.server.ts` — conexão única PostgreSQL LISTEN (`finance_changes`) + emitter para SSE; triggers em `drizzle/0003_realtime_notifications.sql`; `useFinance` assina `/api/realtime` por escopo e mescla refreshes concorrentes.
- `app/services/auth-direct.server.ts` / `session.server.ts` — autenticação e sessão.
- Regra de escopo: `resolveAccountId(userId, scope)` valida a conta ativa.
  `PERSONAL` = conta pessoal do usuário; `ACCOUNT` = conta empresarial com membership.

## UI — seletores principais

- **Login:** lugar `Email`, lugar `Senha`, botão `Entrar`, checkbox `Lembrar conta`,
  link `Esqueci minha senha`, checkbox de termos.
- **Shell:** sidebar com links (`Dashboard`, `Entradas / Saídas`, `Calendário`,
  `Fechamento Mensal`, `Fixos Mensais`, `DRE`, `Orçamento`, `Limites`, `Vendas`,
  `Metas`, `Serviços`, `Parceiros`, `Relatórios Anuais`, `Modelos`,
  `Configurações`). Header com seletor de mês/ano e seletor de escopo.
- **Assistente financeiro:** botão flutuante `Abrir assistente financeiro`;
  painel com header `Assistente Financeiro`, conta ativa, sugestões, composer
  (Enter envia / Shift+Enter quebra linha), confirmação de propostas e botão
  `Limpar conversa`. Backend com ferramentas (`get_financial_summary`,
  `list_transactions`, `list_pending_transactions`, `get_spending_by_category`,
  `compare_periods`, `get_upcoming_bills`, `get_budget_status`,
  `get_goals_progress`, `get_dre`, `get_cash_flow`, `list_accounts` e
  `propose_*`, incluindo `propose_register_payment`).
- **Dashboard:** alertas de pagamento/recebimento abrem `PaymentQuickDialog`
  (valor pago/recebido + data) e registram pagamento parcial/total.
- **Mês/ano:** `MonthYearPicker` — botão `Selecionar mês e ano`, navegação
  `Ano anterior`/`Próximo ano`, grade de 12 meses.
- **Transações:** tabela + botão de novo lançamento; modal `Novo Lançamento` /
  `Editar Lançamento`; seções `Recorrência`, `Boletos e recibos`,
  `Serviço (comissão)`, `Parceiro (indicação)`.
- **Anexos:** input de arquivo (`image/*,application/pdf`), lista com link de
  download e botão `Remover <arquivo>`.
- **Serviços:** botão `Novo serviço` abre modal (`Serviço / procedimento`,
  `Valor (R$)`); lista com `Editar <nome>` / `Excluir <nome>`.
- **Parceiros:** botão `Novo parceiro` abre modal (`Parceiro / indicador`,
  `Tipo`, `Comissão`), lista e seção `Comissões geradas`.
- **Configurações:** abas `Geral`, `Conta`, `Categorias`, `Tags`; criação/edição
  de categorias, tags, empresa, convite e opções ocorre em modais.

## Atalhos / teclado

- `Escape` fecha modais, o picker de mês/ano e edições inline.
- `Enter` confirma edições inline (orçamento, metas, opções de lead, passos de
  serviço, tarefas).
- Calculadora do modal de transação aceita dígitos, operadores e `Backspace`.

## Verificação

```bash
npm run setup      # instala deps + aplica schema
npm run lint       # tsc
npm test           # vitest
npm run build      # build Node/SSR
npm run start      # produção
npx playwright test
```

## Fora de escopo / bloqueado

- Emissão automática de NF (depende de provedor NF-e + certificado).
- Integração CRM × Financeiro (depende de decisão de SSO/sync).
- Domínios oficiais (depende de DNS/infra).
