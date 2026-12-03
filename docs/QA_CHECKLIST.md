# QA Checklist — Genius Finance

Checklist vivo para revisar mudanças antes do deploy. Baseado em matriz de
estados, feedback acionável, autorização no servidor e evidência de execução.

## Como rodar a verificação completa

```bash
npm run lint        # tsc --noEmit
npm test            # Vitest (unitários)
npm run db:migrate  # aplica migrações pendentes
npm run build       # build de produção (SSR Node)
npx playwright test # E2E + acessibilidade (usa build de produção)
```

No CI (`.github/workflows/ci.yml`) os mesmos passos rodam em PostgreSQL 16
efêmero. E2E roda contra `npm run start`, não contra o Vite dev server.

## Matriz de estados por tela

Para cada tela que carrega dados, verifique **cinco** estados — não só a tela
cheia:

| Estado | O que validar |
|---|---|
| Carregando | Skeleton/indicador visível, layout não pula, `aria-busy` no container |
| Vazio (sem dados) | Explica o que aparece ali e oferece a primeira ação |
| Vazio (filtro) | Diz que o filtro não retornou nada e permite limpar |
| Erro | Mensagem em linguagem simples + botão "Tentar novamente"; nunca parece vazio |
| Parcial | Itens que carregaram aparecem; falha da região é sinalizada |
| Cheio | Volume grande não quebra layout nem esconde ações |

Implementado no provider global: `loadError` + `retryLoad` e banner em
`app/routes/_app.tsx`; toast acessível em `app/components/Toast.tsx`.

## Feedback de ações

- [ ] Toda mutação mostra sucesso ou erro (toast global em `mutate` + mensagens
      específicas nos modais).
- [ ] Erro mantém o formulário aberto com os dados preenchidos.
- [ ] Botões de envio ficam `disabled` durante a requisição e não duplicam.
- [ ] Exclusões pedem confirmação e oferecem cancelar de verdade.
- [ ] `Esc` em formulário sujo pede confirmação antes de descartar.
- [ ] Nada de `alert()`/`confirm()` nativo em fluxo novo (use modais/toast).
- [ ] Datas exibidas em `pt-BR` e calculadas em horário local, não UTC.

## Formulários e dados

- [ ] Campos obrigatórios têm `label` associado (`htmlFor`/`id`).
- [ ] Erros aparecem com `role="alert"` e perto do campo.
- [ ] Valores monetários aceitam vírgula e recusam zero/negativo quando inválido.
- [ ] Datas usam `AAAA-MM-DD` no banco e `dd/MM/yyyy` na tela.
- [ ] Selects vazios não viram uuid inválido (`""` → `null`).
- [ ] Criação composta (usuário + conta + membership) roda em transação.

## Autorização e segurança

- [ ] Toda leitura/escrita é filtrada por `accountId` e valida membership no
      servidor (`resolveAccountId`).
- [ ] Ações de conta (`settings`, convites, migração) exigem acesso à conta.
- [ ] Convite só é aceito pelo e-mail destinatário e dentro da validade.
- [ ] APIs JSON retornam 401 JSON (não redirect 302) quando a sessão expira.
- [ ] Erros internos não vazam SQL/mensagem do driver para o cliente.
- [ ] Upload: allowlist de MIME + assinatura real do arquivo + limite 15MB;
      resposta com `nosniff` e CSP sandbox.
- [ ] Webhook: segredo obrigatório, assinatura validada, evento marcado como
      processado só depois do sucesso e escrita atômica.
- [ ] Sessão sem `SESSION_SECRET` falha fechada (nunca usa segredo conhecido).
- [ ] Nenhum segredo/chave no bundle do cliente.

## Acessibilidade (WCAG 2.2 AA — mínimo)

- [ ] Navegação completa só com teclado (Tab/Shift+Tab/Enter/Esc).
- [ ] Foco visível em todos os controles.
- [ ] Diálogos com `role="dialog"`, `aria-modal`, título associado, Esc e foco
      inicial; foco volta ao gatilho ao fechar.
- [ ] Ícones-botão têm `aria-label`.
- [ ] Toasts usam `role="status"`/`alert`.
- [ ] Axe sem violações críticas em login e dashboard
      (`tests/e2e/quality.spec.ts`).

## E2E obrigatório por mudança de fluxo

- [ ] Login/registro e erro de credenciais.
- [ ] Estado vazio e estado filtrado.
- [ ] CRUD de lançamento com recarregamento da página (persistência real).
- [ ] Sessão expirada redireciona para `/login`.
- [ ] Upload/download de anexo e comissão ao marcar como pago (quando afetado).
- [ ] Sem `pageerror` no console durante o fluxo.

## Pendências conhecidas / decisões de produto

- **Fechamento mensal**: hoje soma `PENDING` e `CREDIT_CARD` no total de
  despesas; `totalCreditCard` fica `"0"`. Precisa decisão de produto: fechar
  competência com valores realizados (somente `PAID`) ou previstos.
- **Permissões por módulo**: `usePermissions` não é consumido e a API só valida
  membership; a tela de permissões persiste, mas não restringe ações.
- **Rate limiting** em login e validação pública de documento não implementado.
- **Código público de validação** tem 5 caracteres (~33M combinações) e pode ser
  enumerado; avaliar token extra/rate limit.
- **Fase 3** segue deferida: NF-e, integração CRM×Financeiro e domínios oficiais.
- **Logout via GET**: aceitável com `SameSite=Lax`, mas o ideal é POST.
