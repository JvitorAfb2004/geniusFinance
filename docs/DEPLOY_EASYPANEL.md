# Deploy no Easypanel (VPS Ubuntu)

Guia para publicar o Genius Finance em `financeiro.geniusweb.online` usando o
`Dockerfile` do repositório. A imagem já roda as migrações do banco na subida e
serve o build SSR em Node.

## 1. Pré-requisitos

- VPS Ubuntu com Easypanel instalado e acessível.
- Repositório no GitHub (o Easypanel clona via integração GitHub).
- Branch `feat/postgres-migration` enviada:

```bash
git push origin feat/postgres-migration
```

- Registro DNS criado antes de ativar o HTTPS:

| Tipo | Nome | Valor |
|---|---|---|
| A | `financeiro` | IP público da VPS |

## 2. Criar o PostgreSQL

1. No Easypanel, abra o projeto (ou crie um, ex.: `geniushub`).
2. **+ Service → Postgres**.
3. Nome do serviço: `geniushub-db` (o host interno será esse nome).
4. Defina banco, usuário e uma senha forte. Anote.
5. Após criar, copie a **Internal URL** (aba *Connection*). Ela será o
   `DATABASE_URL`, no formato:
   `postgres://postgres:<senha>@geniushub-db:5432/geniushub`

> Use a URL interna: o app e o banco ficam na mesma rede do projeto.

## 3. Criar o app

1. **+ Service → App**.
2. Nome: `geniushub`.
3. **Source**: GitHub → repositório → branch `feat/postgres-migration`.
4. **Build**: Dockerfile, caminho `Dockerfile`.
5. **Port**: `3000`.
6. **Environment** — adicione:

| Variável | Valor |
|---|---|
| `DATABASE_URL` | Internal URL do Postgres |
| `SESSION_SECRET` | `openssl rand -base64 48` (gere e guarde) |
| `SUPERADMIN_EMAIL` | e-mail do primeiro admin |
| `UPLOAD_DIR` | `/app/uploads` |
| `RUN_MIGRATIONS` | `true` (padrão; use `false` para pular) |

Opcionais (só se usar os recursos): `DEEPSEEK_API_KEY`, `DEEPSEEK_MODEL`,
`AI_AGENT_SECRET`, `RESEND_API_KEY`, `RESEND_FROM`, `ABACATE_API_KEY`,
`ABACATE_WEBHOOK_SECRET`, `ABACATE_PUBLIC_HMAC_KEY`.

7. **Mounts**: crie um volume chamado `uploads` montado em `/app/uploads`.
   Sem isso, boletos/recibos somem a cada deploy.
8. **Domains**: adicione `financeiro.geniusweb.online`, path `/`, porta interna
   `3000`, HTTPS habilitado (Let's Encrypt).
9. **Deploy**.

O log deve mostrar `Applying database migrations...` e depois
`Database migrations applied`. A aplicação sobe em seguida.

## 4. Primeiro acesso

1. Abra `https://financeiro.geniusweb.online`.
2. Registre o usuário com o mesmo e-mail de `SUPERADMIN_EMAIL`.
3. Se o usuário já existia antes da variável, promova pelo console do Postgres:

```sql
UPDATE users SET role = 'superadmin' WHERE email = 'seu@email.com';
```

> O cookie de sessão é `secure` em produção: o login só funciona com HTTPS
> ativo. Testar por IP/HTTP não mantém a sessão.

## 5. Atualizar a aplicação

```bash
git push origin feat/postgres-migration
```

No Easypanel, clique em **Deploy** (ou habilite auto-deploy no push). A imagem é
reconstruída e as migrações pendentes são aplicadas na subida.

## 6. Backup do banco

No console do serviço Postgres:

```bash
pg_dump -U postgres geniushub > /tmp/geniushub.sql
```

Baixe o arquivo ou agende um cron. O volume `uploads` também deve entrar no
backup.

## 7. Problemas comuns

| Sintoma | Causa provável |
|---|---|
| `SESSION_SECRET is required when NODE_ENV=production` | Variável não configurada no app. |
| Container reinicia em loop | `DATABASE_URL` inválida ou Postgres ainda subindo. Veja os logs. |
| Migração falha | Usuário do banco sem permissão de DDL. |
| Upload retorna erro 500 | Volume ausente ou `UPLOAD_DIR` diferente de `/app/uploads`. |
| Login não persiste | HTTPS ainda não emitido; aguarde o certificado no domínio. |
| 502 no domínio | Porta interna diferente de `3000` ou app não subiu. |

## 8. Teste rápido após o deploy

```bash
curl -I https://financeiro.geniusweb.online/login   # espera 200
```

Depois, no navegador: registrar, criar transação, anexar um recibo e recarregar
a página para confirmar que o arquivo continua disponível (volume).
