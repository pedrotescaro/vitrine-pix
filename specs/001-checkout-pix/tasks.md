---
description: "Lista de tarefas da feature 001 (Checkout Pix)"
---

# Tasks: Checkout Pix

**Input**: Design documents from `/specs/001-checkout-pix/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/

**Tests**: obrigatórios nas regras de pagamento (constituição, princípio V). Tarefas de teste vêm antes da implementação e precisam falhar primeiro.

**Organization**: tarefas agrupadas por história de usuário.

## Relação com as fases do `docs/SPEC.md`

| Fase do SPEC               | Fases deste arquivo                                                             |
| -------------------------- | ------------------------------------------------------------------------------- |
| Fase 1, base               | Phase 1 (Setup) + Phase 2 (Foundational)                                        |
| Fase 2, pagamentos no back | Phase 3 (US1, parte back) + Phase 6 (US4)                                       |
| Fase 3, páginas            | Phase 3 (US1, parte páginas) + Phase 4 (US2) + Phase 5 (US3) + Phase 7 (Polish) |

## Format: `[ID] [P?] [Story] Description`

- **[P]**: pode rodar em paralelo (arquivos diferentes, sem dependência pendente)
- **[Story]**: história de usuário (US1 a US4)

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: inicialização do projeto (research R1, R3, R10, R14)

- [x] T001 Atualizar package.json: `"type": "module"`, `engines.node >=24`, scripts `dev`, `build`, `start`, `lint`, `format`, `format:check`, `typecheck`, `test`, `db:migrate`, `db:seed`, `prisma:generate`; instalar dependências de produção e de desenvolvimento listadas em research.md R14
- [x] T002 [P] Criar tsconfig.json (strict, NodeNext, ESM, `noUncheckedIndexedAccess`, sem emissão) e tsconfig.build.json (emite `dist/` a partir de `src/` e `prisma/seed.ts`)
- [x] T003 [P] Criar eslint.config.js (flat config: @eslint/js + typescript-eslint recommendedTypeChecked + eslint-config-prettier) e .prettierrc.json / .prettierignore
- [x] T004 [P] Criar vitest.config.ts (ambiente node, `tests/**/*.test.ts`, cobertura v8)
- [x] T005 [P] Atualizar .gitignore (`src/generated/`, `dist/`, `coverage/`) e criar .dockerignore e .editorconfig

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: infraestrutura que toda história usa

**⚠️ CRITICAL**: nenhuma história começa antes desta fase

### Testes da base (escrever antes, ver falhar)

- [x] T006 [P] Teste unitário do schema de env em tests/unit/config/env.test.ts: aceita config válida; falha sem `DATABASE_URL`; em `production` exige `JUNTOSEFAZ_TOKEN` e recusa segredos de exemplo; nunca inclui valores na mensagem de erro
- [x] T007 [P] Teste unitário do errorHandler e do notFound em tests/unit/middlewares/error-handler.test.ts: `AppError` → status e corpo próprios; `ZodError` → 400 `validation_error` com `details`; JSON malformado → 400 `invalid_request`; erro qualquer → 500 `internal_error` sem stack; rota inexistente → 404 `not_found` (contracts/http-api.md)
- [x] T008 [P] Teste do /health em tests/unit/health/health.routes.test.ts com prisma falso: banco ok → 200 `database: ok`; banco falhando → 503 `database: down` (research R8)

### Implementação da base

- [x] T009 Implementar src/config/env.ts: carrega `.env` com `process.loadEnvFile` se existir; valida com Zod (research R4, R5); exporta `env` tipado e a função pura `parseEnv` (testável)
- [x] T010 [P] Implementar src/lib/logger.ts: pino com redação de authorization, cookie, set-cookie, token, password e secret; pino-pretty só em development (research R6)
- [x] T011 [P] Implementar src/errors/app-error.ts: classe `AppError` (status, code, message, details) e fábricas `notFound`, `validation`, `conflict` etc. (research R7)
- [x] T012 Implementar src/middlewares/error-handler.ts e src/middlewares/not-found.ts no formato único de erro (research R7, contracts/http-api.md)
- [x] T013 Criar prisma/schema.prisma (gerador `prisma-client` ESM em `src/generated/prisma`, datasource postgresql) e prisma.config.ts com os modelos `Product`, `Payment`, `PaymentEvent` e os enums `PaymentStatus` e `PaymentEventSource`, respeitando data-model.md: Product.slug (único), Product.priceCents (int), Payment.id (uuid usado como reference), Payment.userId (opcional), Payment.amountCents (int), Payment.gatewayPaymentId (sem unique, indexado), PaymentEvent.fromStatus (opcional), PaymentEvent.payload (jsonb opcional), além dos índices listados
- [x] T014 Gerar a migration inicial em prisma/migrations/ com `prisma migrate dev --name init`
- [x] T015 [P] Implementar src/lib/prisma.ts: `createPrismaClient(databaseUrl)` com `@prisma/adapter-pg` (research R2)
- [x] T016 Implementar prisma/seed.ts: upsert por slug de 4 produtos válidos segundo data-model.md Product.slug, Product.title e Product.priceCents
- [x] T017 Implementar src/modules/health/health.routes.ts: `GET /health` com `SELECT 1` (research R8)
- [x] T018 Implementar src/app.ts: `createApp({ prisma, logger })` com helmet, pino-http, `express.json({ limit: "32kb" })`, estáticos de src/public, rotas, notFound e errorHandler (research R9)
- [x] T019 Implementar src/server.ts: cria as dependências reais, `listen` na `PORT`, aviso quando `JUNTOSEFAZ_TOKEN` estiver vazio e desligamento gracioso em SIGTERM/SIGINT
- [x] T020 [P] Criar Dockerfile multi-stage (deps → build → runtime, usuário `node`) e docker/entrypoint.sh (migrate deploy → seed → node) (research R12). Também: docker/postgres-init cria o banco `vitrine_test`
- [x] T021 Criar docker-compose.yml: `db` postgres:16-alpine com healthcheck e volume; `app` com build, `depends_on` saudável, env do `.env` e porta 3000 (research R12). Também: docker/postgres-init cria o banco `vitrine_test`
- [x] T022 [P] Criar .github/workflows/ci.yml: Node 24, npm ci, prisma generate, lint, format:check, typecheck, test (research R13)
- [x] T023 Atualizar README.md (Como rodar), AGENTS.md (tabela de comandos), .env.example e docs/AI_USAGE.md com a Fase 1

**Checkpoint**: base pronta. `docker compose up` sobe app + banco com seed, `/health` responde 200 e a CI fica verde. **Parar para revisão do Pedro (fim da Fase 1 do SPEC).**

---

## Phase 3: User Story 1 - Comprar um produto com Pix (Priority: P1) 🎯 MVP

**Goal**: vitrine → produto → formulário → pagamento criado no gateway → página de status com Pix copiável

**Independent Test**: comprar um produto pela página e ver a página de status com valor, código Pix e "Pendente"

### Testes da US1 (escrever antes, ver falhar)

- [x] T024 [P] [US1] Teste unitário em tests/unit/lib/money.test.ts: centavos ↔ decimal (`3990` ↔ `39.9`, `100` ↔ `1`, sem erro de ponto flutuante) e formatação `R$ 39,90`
- [x] T025 [P] [US1] Teste unitário em tests/unit/payments/status-machine.test.ts: todas as transições válidas e inválidas de data-model.md "Máquina de estados"; mesmo status não é transição
- [x] T026 [P] [US1] Teste unitário em tests/unit/gateways/juntosefaz.gateway.test.ts com nock: corpo enviado (valor decimal, reference = Payment.id), mapeamento 401/404/503 → `gateway_unavailable`, 422 → `invalid_amount`, 429 com retry → `gateway_rate_limited`, 5xx com retry, timeout → `gateway_timeout`, token nunca aparece no erro
- [x] T027 [P] [US1] Teste unitário em tests/unit/payments/payment.schemas.test.ts: data-model.md Payment.customerName e Payment.customerEmail (trim, minúsculas, limites) e o campo de valor enviado pelo cliente é descartado
- [x] T028 [P] [US1] Teste de integração em tests/integration/payments.create.test.ts (Postgres de teste + nock): cria com sucesso e grava `PaymentEvent` de criação; valor manipulado no body é ignorado (Payment.amountCents = Product.priceCents); gateway 401 → 502 e pagamento `FAILED`; timeout → 504 e `FAILED`; produto inativo → 404

### Implementação da US1 (back)

- [x] T029 [P] [US1] Implementar src/lib/money.ts (`centsToDecimal`, `decimalToCents`, `formatBRL`)
- [x] T030 [P] [US1] Implementar src/modules/payments/status-machine.ts (`canTransition`, `assertTransition`, `isFinal`, `isSettled`) conforme data-model.md
- [x] T031 [P] [US1] Implementar src/gateways/payment-gateway.ts (interface `PaymentGateway` e tipos de entrada e saída) e src/gateways/gateway.errors.ts (`GatewayError` com `kind`)
- [x] T032 [US1] Implementar src/gateways/juntosefaz.gateway.ts: fetch com AbortController (`JUNTOSEFAZ_TIMEOUT_MS`), retry com backoff 300/900 ms só para 429/5xx, conversão de centavos só aqui, mapeamento de erros (contracts/http-api.md "Chamada ao gateway")
- [x] T033 [P] [US1] Implementar src/modules/products/ (repository, service, schemas, controller, routes): `GET /api/v1/products` e busca por slug só de ativos (data-model.md Product.active)
- [x] T034 [P] [US1] Implementar src/modules/payments/payment.schemas.ts (Zod) para data-model.md Payment.customerName, Payment.customerEmail e o `productId`
- [x] T035 [US1] Implementar src/modules/payments/payment.repository.ts: criar com evento inicial, transicionar status + `PaymentEvent` na mesma transação (data-model.md PaymentEvent.payload sem dados sensíveis), buscar por id com produto
- [x] T036 [US1] Implementar src/modules/payments/payment.service.ts: `createPayment` (valor de data-model.md Product.priceCents copiado para Payment.amountCents, grava PENDING, chama o gateway, salva Payment.gatewayPaymentId e Payment.pixCode, aplica status final se vier na criação, marca FAILED com Payment.failureReason em erro de gateway) e `getPayment`
- [x] T037 [US1] Implementar src/modules/payments/payment.controller.ts e payment.routes.ts: `POST /api/v1/payments` (201) e `GET /api/v1/payments/:id`, registrando tudo em src/app.ts com injeção do gateway

**Checkpoint**: API de pagamentos funcionando e testada. **Parar para revisão do Pedro (fim da Fase 2 do SPEC).**

### Implementação da US1 (páginas)

- [x] T038 [US1] Configurar EJS em src/app.ts e criar src/views/layout.ejs e partials (header com logo, footer, flash)
- [x] T039 [P] [US1] Criar src/public/css/app.css (mobile first, um breakpoint em 768 px, cores do logo)
- [x] T040 [US1] Implementar src/modules/pages/pages.routes.ts e src/views/pages/home.ejs (vitrine) e product.ejs (detalhe + formulário) (contracts/pages.md)
- [x] T041 [US1] Implementar `POST /produtos/:slug/comprar` reutilizando o payment.service e redirecionando 303 para `/pagamentos/:id`
- [x] T042 [US1] Criar src/views/pages/payment-status.ejs e src/public/js/copy-pix.js (botão copiar com "Copiado!" e `aria-live`)

**Checkpoint**: US1 completa de ponta a ponta

---

## Phase 4: User Story 2 - Acompanhar o status sem recarregar (Priority: P2)

**Goal**: status com texto e cor, atualizado a cada 5 s até status final ou 10 min

**Independent Test**: mudar o status no banco com a página aberta e ver a mudança em até 5 s

- [x] T043 [P] [US2] Criar src/views/partials/status-badge.ejs com rótulo e cor por status (contracts/pages.md)
- [x] T044 [US2] Criar src/public/js/payment-status.js: polling de 5 s em `GET /api/v1/payments/:id`, para em `isSettled` ou após 10 min e mostra "Recarregar"
- [x] T045 [US2] Incluir `isSettled` na resposta de `GET /api/v1/payments/:id` (contracts/http-api.md) e teste em tests/integration/payments.get.test.ts

---

## Phase 5: User Story 3 - Entender e se recuperar de erros (Priority: P2)

**Goal**: mensagens claras, formulário preservado, sem cobrança duplicada

**Independent Test**: enviar e-mail inválido e depois com o gateway fora do ar; ver mensagens e campos preservados

- [x] T046 [P] [US3] Teste de integração em tests/integration/pages.checkout.test.ts: erro de validação re-renderiza com valores e mensagens (422); falha do gateway mostra aviso geral
- [x] T047 [US3] Mostrar erros por campo e o aviso geral em src/views/pages/product.ejs, preservando os valores digitados
- [x] T048 [US3] Criar src/public/js/checkout-form.js: desabilita o botão e mostra "Processando..." no envio
- [x] T049 [US3] Fazer o errorHandler renderizar src/views/pages/error.ejs quando a requisição pedir HTML
- [x] T050 [US3] Rate limit da compra em src/middlewares/rate-limit.ts (express-rate-limit) aplicado em `POST /produtos/:slug/comprar` e `POST /api/v1/payments`

---

## Phase 6: User Story 4 - Avaliar pela API e subir com um comando (Priority: P3)

**Goal**: API documentada nos contratos e subida com um comando validada

**Independent Test**: seguir quickstart.md do zero numa máquina limpa

- [x] T051 [P] [US4] Teste de integração em tests/integration/products.test.ts: lista só ativos, ordenada por título
- [x] T052 [US4] Adicionar o serviço Postgres e `prisma migrate deploy` na CI (.github/workflows/ci.yml) para rodar os testes de integração
- [x] T053 [US4] Smoke test opcional contra o staging em tests/integration/gateway.smoke.test.ts, pulado sem `JUNTOSEFAZ_TOKEN`

---

## Phase 7: Polish & Cross-Cutting Concerns

- [x] T054 [P] Revisar acessibilidade (labels, contraste, foco) e responsividade das páginas
- [x] T055 Executar todos os cenários de quickstart.md e registrar o resultado
- [x] T056 Atualizar README.md, docs/AI_USAGE.md e docs/DECISIONS.md com o que foi feito na feature

---

## Phase 8: Validação do gateway e melhoria da vitrine (pedido do Pedro, 27/11)

- [x] T057 Script `scripts/gateway-smoke.ts` (`npm run gateway:smoke`): requisições reais ao staging, investigações e relatório em docs/gateway/TEST_REPORT.md
- [x] T058 [P] Teste unitário de falha de conexão no adapter em tests/unit/gateways/juntosefaz.gateway.test.ts
- [x] T059 Campo data-model.md Product.imageUrl (migration `product_image`), seed com imagens em src/public/img/products e `imageUrl` nos DTOs de produto e pagamento
- [x] T060 Busca (FR-023) em product.repository.ts, product.service.ts, product.schemas.ts, rota da API e vitrine, com testes em tests/integration/products.test.ts e pages.test.ts
- [x] T061 Novo layout das páginas (src/views, src/public/css/app.css), fontes em src/public/fonts e carrossel em src/public/js/carousel.js
- [x] T062 Prints de desktop e celular em docs/img e documentação (README, DECISIONS, AI_USAGE)

## Dependencies & Execution Order

- Setup (Phase 1) → Foundational (Phase 2) → US1 (Phase 3) → US2, US3 e US4 (podem andar em paralelo depois da US1) → Polish
- Dentro da US1: testes (T024–T028) → money/status-machine/gateway → service → controller → páginas
- US2 e US3 dependem das páginas da US1; a US4 depende da API da US1

## Parallel Example: User Story 1

```text
T024 money.test.ts | T025 status-machine.test.ts | T026 juntosefaz.gateway.test.ts | T027 payment.schemas.test.ts
T029 money.ts      | T030 status-machine.ts      | T031 payment-gateway.ts         | T033 products/ | T034 payment.schemas.ts
```

## Implementation Strategy

1. **MVP**: Phases 1–3 (base + compra de ponta a ponta) já atendem os requisitos mínimos do desafio.
2. Depois US2 (polling) e US3 (erros e duplo clique), que contam em UX e segurança.
3. US4 e Polish fecham a avaliação (CI com integração, smoke test, quickstart).
4. Parar para revisão do Pedro ao fim de cada fase do SPEC (checkpoints marcados).
