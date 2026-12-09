# ADR 0057 — Área administrativa no Worker e no aplicativo

- **Status:** Aceito
- **Data:** 2026-12-09
- **Relacionado:** Atualiza o ADR 0024 (que originalmente mantinha a administração apenas via CLI `wrangler`).

## Contexto

Gerar códigos de convite para beta testers, acompanhar o consumo do plano gratuito da Cloudflare (R2, D1 e Workers) e revogar sessões exigia rodar `node server/admin.js` na linha de comando com `wrangler`. Isso tornava o fluxo lento para convidar pessoas e dificultava observar padrões de sincronização no dia a dia.

## Decisão

Expor rotas `/v1/admin/*` e `GET /v1/account/me` no Worker de sincronização, restritas exclusivamente a contas autenticadas cujo e-mail normalizado esteja configurado na variável de ambiente `ADMIN_EMAILS` do Worker:

- `GET /v1/account/me` informa `{ id, email, name, isAdmin }` para a sessão ativa.
- `GET /v1/admin/overview` retorna metadados de R2, D1, convites, contas, telemetria por operação em memória do isolado (sem escritas extras no D1) e, quando `CF_API_TOKEN` e `CF_ACCOUNT_ID` estiverem configurados, métricas diárias oficiais da API GraphQL da Cloudflare com cache em memória.
- `POST /v1/admin/invites` gera códigos de uso único (80 bits, Crockford base32) com etiqueta opcional (`0006_invite_labels.sql`), armazenando apenas o hash SHA-256.
- `DELETE /v1/admin/invites/:hash` revoga convites pendentes.
- `POST /v1/admin/accounts/:id/revoke` encerra sessões ativas de uma conta.

No aplicativo, a tela **Administração** abre como página cheia (no espaço da nota), acessível apenas pelo menu principal e pela paleta de comandos quando `isAdmin` for verdadeiro.

## Alternativas consideradas

- **Manter apenas o CLI `server/admin.js`:** evita rotas extras no Worker, mas impede gerar convites rapidamente pelo app e consultar cotas da Cloudflare sem terminal.
- **Persistir telemetria de cada requisição no D1:** forneceria histórico completo sem token da Cloudflare, mas consumiria a própria cota de 100.000 linhas escritas/dia do plano grátis do D1.

## Consequências

- O controle de acesso permanece 100% no servidor (`ADMIN_EMAILS`); nenhuma conta consegue se promover pelo banco ou cliente.
- O modelo de criptografia ponta a ponta (E2E) permanece intacto: a área administrativa lê apenas metadados operacionais e nunca acessa o conteúdo das notas.
- O CLI `server/admin.js` continua funcionando normalmente como alternativa.
