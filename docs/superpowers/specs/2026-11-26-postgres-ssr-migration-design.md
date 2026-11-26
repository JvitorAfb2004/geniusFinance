# Design Document: Migração Firebase para PostgreSQL com SSR e Login Direto

- **Data:** 2026-11-26
- **Status:** Aprovado
- **Branch:** `feat/postgres-migration` (código original preservado intacto na `main`)

---

## 1. Visão Geral e Objetivos

O GeniusHub atualmente utiliza Firebase (Firestore, Firebase Auth, Realtime listeners) em um modelo híbrido com chamadas client-side. Este projeto migra a arquitetura para:
1. **Banco de Dados PostgreSQL:** Hospedado na VPS dedicada, gerenciado com **Drizzle ORM** e **drizzle-kit**.
2. **Autenticação Direta e Segura:** Login exclusivo por e-mail e senha (sem Google Auth), com sessões em cookies `HttpOnly` gerenciadas nativamente pelo React Router v7 no servidor.
3. **Server-Side Rendering (SSR):** Carregamento de dados nos `loaders` e mutações via `actions` do React Router, eliminando spinners desnecessários e dependências pesadas do Firebase no client.
4. **Script de Migração de Dados:** Extração dos dados existentes no Firestore e inserção estruturada no PostgreSQL, atribuindo uma senha temporária aos usuários migrados.

---

## 2. Pilha Tecnológica e Arquitetura

- **Framework Web & SSR:** React Router v7 (`@react-router/node`, `@react-router/serve`)
- **Banco de Dados:** PostgreSQL 16+ na VPS (`postgres://postgres:***@vps.jvitorafb.site:5433/finance?sslmode=disable`)
- **Driver e ORM:** `postgres` (postgres.js) + `drizzle-orm` + `drizzle-kit`
- **Criptografia de Senhas:** `bcryptjs`
- **Sessões:** `createCookieSessionStorage` do React Router v7 armazenando sessão em cookie `HttpOnly`, `SameSite=Lax`, criptografado
- **Migração:** Script Node/TS (`scripts/migrate-firebase-to-postgres.ts`)

---

## 3. Especificação do Schema Relacional (Drizzle ORM)

### 3.1. Núcleo de Usuários e Multi-tenancy
- `users`:
  - `id` (uuid, PK)
  - `email` (varchar(255), unique, not null)
  - `name` (varchar(255), not null)
  - `password_hash` (varchar(255), not null)
  - `role` (varchar(50), default 'user')
  - `must_change_password` (boolean, default false)
  - `created_at` (timestamp, default now())
  - `updated_at` (timestamp, default now())

- `accounts` (Contas Pessoais ou Empresariais):
  - `id` (uuid, PK)
  - `name` (varchar(255), not null)
  - `type` (varchar(20), not null - 'PERSONAL' | 'BUSINESS')
  - `owner_id` (uuid, FK users.id)
  - `created_at` (timestamp, default now())

- `account_members`:
  - `id` (uuid, PK)
  - `account_id` (uuid, FK accounts.id)
  - `user_id` (uuid, FK users.id)
  - `role` (varchar(50), not null - 'admin' | 'member' | 'viewer')
  - `permissions` (jsonb)
  - `created_at` (timestamp, default now())

- `account_invites`:
  - `id` (uuid, PK)
  - `account_id` (uuid, FK accounts.id)
  - `email` (varchar(255), not null)
  - `role` (varchar(50), not null)
  - `token` (varchar(255), unique)
  - `status` (varchar(20), default 'pending')
  - `expires_at` (timestamp)

### 3.2. Módulo Financeiro
- `categories`:
  - `id` (uuid, PK)
  - `account_id` (uuid, FK accounts.id)
  - `name` (varchar(100), not null)
  - `type` (varchar(20), not null - 'income' | 'expense')
  - `color` (varchar(50))
  - `icon` (varchar(50))
  - `is_default` (boolean, default false)

- `transactions`:
  - `id` (uuid, PK)
  - `account_id` (uuid, FK accounts.id, index)
  - `user_id` (uuid, FK users.id)
  - `category_id` (uuid, FK categories.id)
  - `description` (varchar(255), not null)
  - `amount` (numeric(12, 2), not null)
  - `type` (varchar(20), not null - 'income' | 'expense')
  - `status` (varchar(20), not null - 'paid' | 'pending')
  - `date` (date, not null)
  - `due_date` (date)
  - `payment_method` (varchar(50))
  - `recurrence` (jsonb)
  - `tags` (jsonb)
  - `notes` (text)
  - `created_at` (timestamp, default now())

- `budgets`, `spending_limits`, `sales_targets`, `financial_goals`, `monthly_closings`:
  - Modelados com `account_id` FK, campos numéricos e datas normalizadas.

### 3.3. Módulos Operacionais e CRM
- `leads`: CRM e pipeline de vendas (`account_id`, `name`, `email`, `phone`, `status`, `value`, etc.)
- `lead_options`: Configurações de campos e etapas do pipeline.
- `service_types`: Tipos de serviços ofertados.
- `projects` e `project_tasks`: Gestão de projetos e kanban de tarefas.
- `suppliers`: Cadastro de fornecedores.
- `doc_templates` e `generated_documents`: Modelos e documentos gerados com código de validação.

---

## 4. Autenticação e Sessão SSR

1. **Remoção do Google Auth:**
   - Botão e fluxos de login com Google removidos de `app/routes/login.tsx` e componentes relacionados.
   - Formulário de login mantém apenas E-mail e Senha.
2. **Gerenciador de Sessão (`app/services/session.server.ts`):**
   - Cookie assinado `__session` contendo `userId` e `activeScopeId`.
   - Funções auxiliares:
     - `createUserSession(userId, redirectTo, request)`
     - `requireUser(request)`
     - `getActiveScope(request, userId)`
     - `logout(request)`
3. **Proteção de Rotas:**
   - O layout `_app.tsx` e as rotas filhas validam a sessão no `loader`.
   - Se não autenticado, redirecionam imediatamente via HTTP 302 para `/login?redirect=...`.

---

## 5. Fluxo de Dados SSR e React Router

- **Leitura (Loaders):**
  - As rotas buscam seus dados no servidor através de queries Drizzle tipadas.
  - Dados são retornados prontos para os componentes via `useLoaderData()`.
- **Mutações (Actions):**
  - Criação, edição e exclusão de transações e registros são processadas no `action` da rota ou em resource routes (`/api/...`).
  - O React Router revalida automaticamente todos os loaders ativos após qualquer `action`, garantindo dados sincronizados sem complexidade de WebSockets.

---

## 6. Script de Migração Firebase -> Postgres

- Localização: `scripts/migrate-firebase-to-postgres.ts`.
- Execução: `tsx scripts/migrate-firebase-to-postgres.ts`.
- Funcionamento:
  1. Conecta ao Firebase Admin SDK e ao Drizzle / Postgres.
  2. Cria as tabelas via migrações do Drizzle.
  3. Varre as coleções do Firestore (`users`, `accounts`, `transactions`, `categories`, etc.).
  4. Para cada usuário, insere em `users` com hash bcrypt de uma senha padrão temporária (ex: `Genius@2026`) e flag `must_change_password = true`.
  5. Insere entidades com mapeamento consistente de IDs para preservar integridade relacional.

---

## 7. Critérios de Sucesso e Verificação

1. Todas as migrações do Drizzle aplicam perfeitamente no PostgreSQL da VPS.
2. Script de migração executa sem erros e popula as tabelas com os dados do Firestore.
3. Login direto com e-mail e senha autentica com sucesso e gera cookie de sessão seguro.
4. Remoção total de referências a Google Auth na tela de login.
5. Telas financeiras carregam via SSR sem depender dos listeners do Firebase.
6. Tipagem TypeScript sem erros (`npm run lint`).
7. Testes automatizados passando (`npm run test`).
