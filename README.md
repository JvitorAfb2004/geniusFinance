# Genius Finance (GeniusHub)

Plataforma de gestão financeira, comercial e de projetos. React Router v7 + SSR
em Node.js, PostgreSQL via Drizzle ORM, autenticação por e-mail/senha.

## Requisitos

- Node.js 20+
- PostgreSQL 16+

## Setup (idempotente)

```bash
cp .env.example .env   # preencha DATABASE_URL e SESSION_SECRET
npm run setup          # valida Node/.env, instala deps e aplica o schema
npm run dev            # http://localhost:3000
```

O `npm run setup` pode ser executado novamente sem efeitos colaterais: ele só
instala dependências quando `node_modules` não existe e o `drizzle-kit push` é
idempotente.

## Produção (VPS)

O deploy recomendado é via Dockerfile no Easypanel. Passo a passo completo em
[`docs/DEPLOY_EASYPANEL.md`](docs/DEPLOY_EASYPANEL.md).

```bash
npm install
npm run build
npm run start          # react-router-serve em build/server/index.js
```

A imagem Docker roda `npm run db:migrate` na subida (desativável com
`RUN_MIGRATIONS=false`). O `.env` é carregado automaticamente por
`app/db/index.server.ts`. Anexos são gravados em `uploads/` (configurável por
`UPLOAD_DIR`), então produção exige runtime Node com volume persistente —
não Cloudflare Workers.

## Comandos

| Comando | Descrição |
|---|---|
| `npm run setup` | Setup completo e idempotente. |
| `npm run db:migrate` | Aplica as migrações SQL pendentes (`drizzle/`). |
| `npm run dev` | Servidor de desenvolvimento. |
| `npm run build` | Build de produção (client + SSR). |
| `npm run start` | Sobe o build de produção. |
| `npm run lint` | `tsc --noEmit`. |
| `npm test` | Testes unitários (Vitest). |
| `npx playwright test` | Testes E2E (requer Chromium). |
| `npx drizzle-kit push` | Aplica o schema no banco. |

## Mapa do projeto

Consulte [`docs/FEATURE_MAP.md`](docs/FEATURE_MAP.md) para módulos, rotas,
comandos e seletores de UI, e [`docs/QA_CHECKLIST.md`](docs/QA_CHECKLIST.md)
para a matriz de estados, segurança e checklist de release.

## Agente financeiro (DeepSeek)

Variáveis server-side:

- `DEEPSEEK_API_KEY`: chave da API oficial da DeepSeek.
- `DEEPSEEK_MODEL`: opcional; padrão `deepseek-v4-flash`.
- `AI_AGENT_SECRET`: segredo para assinatura das propostas do agente.
