# Prompt: Feature 002, contas de usuário e histórico de compras

> Como usar: cole tudo abaixo da linha no Claude Code, na raiz do projeto. Antes, faça o merge do PR #2 e atualize a `main` (`git checkout main && git pull`).

---

Vamos fazer a **feature 002 (contas de usuário e histórico de compras)** do Vitrine Pix. A feature 001 (checkout Pix, Fases 0 a 3, validação do gateway e vitrine nova) já está na `main`.

## Leia antes de qualquer coisa

1. `AGENTS.md` (regras do projeto) e `.specify/memory/constitution.md` (princípios, com prioridade sobre qualquer preferência sua).
2. `docs/SPEC.md`, principalmente as seções 8 (modelo de dados), 9 (API) e 10 (front).
3. `docs/speckit/features/002-contas-historico.md`: é a entrada da feature, com os blocos Specify, Clarify e Plan.
4. `docs/speckit/plan-base.md` e `docs/DECISIONS.md`.
5. Para seguir o padrão, a feature 001 inteira em `specs/001-checkout-pix/` e o código atual:
   - `src/app.ts` e `src/middlewares/`;
   - `src/modules/pages/`, `src/modules/payments/` e `src/modules/products/`;
   - `src/views/`;
   - `tests/integration/helpers.ts`.

## Fluxo Spec Kit (obrigatório, nesta ordem)

1. **Branch:** comece da `main` atualizada. Rode o hook `/speckit-git-feature` com `GIT_BRANCH_NAME=002-contas-historico`.
2. **`/speckit-specify`:** use o bloco "Specify" do arquivo da feature. A spec fica em `specs/002-contas-historico/spec.md`, com o checklist de qualidade.
3. **Clarify:** registre na seção "Clarifications" da spec as respostas que já estão no bloco "Clarify" do arquivo, como foi feito na 001. Decida e registre também estes pontos, que o arquivo não cobre:
   - **Pagamentos antigos, sem dono (criados na 001):** recomendação é responder 404 para qualquer pessoa, porque não há como provar quem é o dono.
   - **CSRF na API JSON:** recomendação é proteger com `csrf-csrf` só os formulários das páginas. A API aceita apenas `application/json` com cookie `SameSite=Lax`: um formulário de outro site não consegue enviar JSON com o cookie sem passar pelo CORS. Registre isso em `DECISIONS.md`.
   - **Hash de senha:** a constituição diz bcrypt. Confira se o pacote `bcrypt` (nativo) compila na imagem `node:24-alpine`. Se não compilar, use `bcryptjs` (JS puro, mesma API) e registre a troca em `DECISIONS.md`.
4. **`/speckit-plan`:** use `docs/speckit/plan-base.md` mais o bloco "Plan" da feature. Gere `plan.md`, `research.md`, `data-model.md`, `contracts/` e `quickstart.md`. Confira as versões atuais no npm, como na 001.
5. **`/speckit-tasks`:** testes antes da implementação, organizados por história de usuário.
6. **Mostre um resumo** da spec, do plano e das tarefas e **espere meu ok** antes de escrever código de produção.
7. **Implemente uma fase de `tasks.md` por vez.** Ao fim de cada fase, pare e mostre: o que mudou, como testar e quais decisões tomou.

## Regras de trabalho

- **TDD:** escreva os testes primeiro, rode, me mostre que falham e só depois implemente. Nunca escreva teste de regra de segurança depois do código.
- **Comentários:** todo arquivo novo começa com um comentário em português dizendo o que faz e por quê. Decisões não óbvias levam comentário curto na linha, como no resto do projeto.
- **Dependências:** antes de instalar, diga qual, por quê e a alternativa sem ela. Use versões exatas (`--save-exact`). Previstas: `express-session`, `connect-pg-simple`, `bcrypt` (ou `bcryptjs`), `csrf-csrf`, `cookie-parser` (se o `csrf-csrf` exigir) e os `@types` correspondentes.
- **Segredos:** nunca leia nem imprima o `.env`.
- **Nunca confie no front-end:** a identidade vem da sessão no servidor, nunca de um campo do formulário ou do corpo da requisição.
- **Commits:** só quando eu pedir. Commits pequenos, em português, Conventional Commits, **sem** `Co-Authored-By` e sem atribuição a IA.

## O que construir (detalhes que não podem faltar)

### 1. Modelo de dados (migration nova)

- **`User`** (`users`): `id` uuid, `name` (2 a 100), `email` único e sempre em minúsculas (até 254), `passwordHash`, `createdAt`.
- **`Payment.userId`:**
  - vira FK para `User`, com `onDelete: Restrict`;
  - continua **opcional no banco**, por causa dos pagamentos antigos da 001;
  - toda compra nova grava o `userId`, e o service garante isso.
- **Tabela de sessões do `connect-pg-simple`:** declare um modelo `Session` no `schema.prisma` (`@@map("session")`, colunas `sid`, `sess` em json e `expire` com índice), com a estrutura que o `connect-pg-simple` espera.
  - **Não use `createTableIfMissing`.** Se a tabela for criada fora do Prisma, o `prisma migrate dev` vê uma diferença entre o banco e o schema (drift) e pede para apagar o banco.
  - Registre essa decisão em `DECISIONS.md`.
- Atualize o seed se fizer sentido. Exemplo: um usuário de demonstração cuja senha vem de uma variável do `.env.example` e nunca fica fixa no código.

### 2. Senhas

- Hash com bcrypt, custo 12 (ou o padrão seguro da biblioteca escolhida). Nunca guarde, logue nem devolva a senha.
- Regra da senha: mínimo 8 caracteres, pelo menos uma letra e um número, máximo 72 bytes (o bcrypt ignora o que passar disso).
- Login com e-mail inexistente também executa a comparação de hash, contra um hash fictício fixo. Assim o tempo de resposta não revela se o e-mail está cadastrado.
- `password` e `passwordHash` já estão no redact do logger. Confirme com um teste.

### 3. Sessão

- `express-session` com store `connect-pg-simple` (no mesmo PostgreSQL).
- **Cookie:**
  - nome próprio (`vp.sid`; não use o padrão `connect.sid`);
  - `httpOnly`, `sameSite: "lax"`, `secure` em produção;
  - `maxAge` de 7 dias com `rolling: true` (expira depois de 7 dias sem uso);
  - `saveUninitialized: false`.
- **Login:** chame `req.session.regenerate()` antes de gravar o usuário. Isso evita *session fixation*. Guarde na sessão só o `userId`.
- **Logout:** `req.session.destroy()` e limpe o cookie.
- **`SESSION_SECRET`:** já é validado no `env.ts`.
- **Testes:** o app de teste precisa de sessão funcionando, com store em memória ou no banco de teste. Explique a escolha.

### 4. Autenticação e autorização

- Um middleware carrega o usuário da sessão em `res.locals.currentUser`, para as views usarem.
- **`requireAuth`:**
  - nas páginas, redireciona (303) para `/entrar?next=<caminho>`;
  - na API, responde 401 `unauthenticated` no formato padrão de erro.
- **`next` só aceita caminho interno.** Precisa começar com `/` e não pode começar com `//` nem conter `\`. Isso evita *open redirect*. Teste unitário obrigatório.
- **Pagamento de outro usuário:** 404 `payment_not_found`, nunca 403, para não revelar que o pagamento existe. Vale para a API e para as páginas. O filtro por `userId` fica **no repository**, na própria consulta. Não busque primeiro e compare depois.
- **Rate limit de login:** 5 tentativas a cada 15 minutos por **IP + e-mail** (`keyGenerator` próprio). A mensagem de erro é genérica: "E-mail ou senha inválidos."

### 5. CSRF (páginas)

- `csrf-csrf` (*double submit cookie*) em **todo** POST de página: cadastro, login, logout e compra.
- O token vai num `<input type="hidden" name="_csrf">` em cada formulário, por meio de um partial (`partials/csrf.ejs`).
- Token inválido ou ausente: 403 com a página de erro.

### 6. API

| Método | Rota | Auth | Resposta |
|---|---|---|---|
| POST | `/api/v1/auth/register` | não | 201 `{ user: { id, name, email } }` e já inicia a sessão; 409 `email_taken` |
| POST | `/api/v1/auth/login` | não | 200 `{ user }`; 401 `invalid_credentials` (mensagem genérica); 429 no limite |
| POST | `/api/v1/auth/logout` | sim | 204 |
| GET | `/api/v1/auth/me` | sim | 200 `{ user }` |
| GET | `/api/v1/payments?page=` | sim | `{ data, page, pageSize: 10, total, totalPages }`, do mais recente para o mais antigo |
| GET | `/api/v1/payments/:id` | sim | DTO atual + `events[]` (`fromStatus`, `toStatus`, `source`, `createdAt`), só se o pagamento for do usuário |
| POST | `/api/v1/payments` | **sim** | o `userId` vem da sessão |

- `page` validado com Zod: inteiro ≥ 1, padrão 1. Página além do fim devolve `data: []`.
- Atualize `specs/002-contas-historico/contracts/` e a seção "API" do README.

### 7. Páginas (seguindo o layout atual)

- **`GET/POST /cadastro` e `GET/POST /entrar`:**
  - formulários com validação no HTML e no servidor;
  - erros ao lado dos campos, mantendo o que foi digitado, exceto a senha;
  - depois do login, redireciona para `next` ou para `/`.
- **Logout:** `POST /sair` por um formulário com botão. Nunca por GET.
- **Barra superior:**
  - deslogado: "Entrar" e "Criar conta";
  - logado: "Olá, {nome}", "Minhas compras" e "Sair".
- **Página de produto:**
  - deslogado: a caixa de compra mostra "Entre para comprar", com link para `/entrar?next=/produtos/<slug>`;
  - logado: nome e e-mail já vêm preenchidos com os dados da conta. O comprador ainda pode editar, mas o `userId` sempre vem da sessão.
- **`GET /minhas-compras`:**
  - lista paginada de 10 em 10 com produto (miniatura), valor, data e selo de status;
  - estado vazio com link para a vitrine.
- **`GET /pagamentos/:id`:** exige login e ser o dono. Acrescente a linha do tempo de eventos com data, de → para e origem (Criação, API, Webhook, Manual, Simulador), com textos em português vindos de `view-helpers.ts`.
- **Acessibilidade e responsividade:** mesmo nível da 001. Confira em 1280 px e 375 px.

### 8. Testes que não podem faltar

**Unitários:**
- regra de senha;
- validação do `next`;
- hash e comparação de senha;
- textos da origem dos eventos;
- schemas de cadastro, login e paginação.

**Integração:**
1. cadastro com sucesso cria a sessão; e-mail duplicado com maiúsculas diferentes → 409;
2. login certo, login errado (mensagem genérica) e e-mail inexistente (mesma mensagem);
3. rate limit: a 6ª tentativa de login em 15 minutos → 429;
4. logout destrói a sessão: depois dele, `/api/v1/auth/me` → 401;
5. cookie com `HttpOnly` e `SameSite=Lax`;
6. `POST /api/v1/payments` sem login → 401; com login, grava o `userId` da sessão, mesmo se o body mandar outro `userId`;
7. **usuário A não vê o pagamento de B**: 404 na API e na página;
8. pagamento antigo sem dono → 404;
9. histórico paginado: ordem do mais recente para o mais antigo, `total` e `totalPages` corretos, página vazia;
10. `events[]` em ordem cronológica;
11. formulário de página sem token CSRF → 403; com token → sucesso;
12. página protegida sem login → 303 para `/entrar?next=...`; `next=//site-malicioso.com` é ignorado.

**Testes existentes:** os de compra e de status passam a precisar de login. Crie no `helpers.ts`:
- `createUser()`;
- `loginAgent()`: devolve um `request.agent` do Supertest já autenticado;
- `getCsrfToken(agent, path)`: lê o token do HTML.

**Nenhum teste existente pode ser apagado** para "passar". Adapte.

## Critérios de aceite (o que vou conferir)

- [ ] `npm run lint`, `npm run format:check`, `npm run typecheck` e `npm test` passam sem erro.
- [ ] Os testes de segurança foram vistos falhando antes da implementação (me mostre a saída).
- [ ] Fluxo no navegador: criar conta → comprar (nome e e-mail preenchidos) → ver em "Minhas compras" → abrir o pagamento com a linha do tempo → sair.
- [ ] Com dois usuários, um não acessa o pagamento do outro, nem pela URL nem pela API.
- [ ] O cookie de sessão tem `HttpOnly` e `SameSite=Lax` (confira no DevTools ou no teste).
- [ ] `docker compose up --build` continua saudável e aplica a migration nova sozinho.
- [ ] `npm run gateway:smoke` continua passando. A feature não mexe no adapter.
- [ ] Nenhum segredo no diff. `.env.example` atualizado se surgir variável nova.

## Documentação ao final

- **`specs/002-contas-historico/tasks.md`:** tudo marcado `[x]`, com evidência.
- **`docs/DECISIONS.md`:** tabela de sessão no Prisma, CSRF só nas páginas, pagamentos antigos sem dono, escolha do hash, rate limit por IP + e-mail.
- **`docs/AI_USAGE.md`:** uma linha por fase.
- **`README.md`:**
  - marque as funcionalidades de conta e histórico;
  - atualize "Páginas", "API" e "Segurança" (sessão, CSRF, isolamento por usuário);
  - acrescente as linhas da feature 002 na tabela "Andamento";
  - inclua prints novos (login, minhas compras, linha do tempo), gerados como na rodada anterior.
- **`AGENTS.md`:** atualize se surgir comando novo.

## Ao terminar cada fase

Pare e me mostre:
1. o que mudou (arquivos e o papel de cada um);
2. como testar, com os comandos prontos;
3. as decisões e o porquê, em linguagem simples;
4. o que ficou pendente ou não verificado.

Espere o meu ok antes de seguir para a próxima fase ou de commitar.
