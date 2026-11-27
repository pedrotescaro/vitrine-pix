# Implementation Plan: Checkout Pix

**Branch**: `001-checkout-pix` | **Date**: 2026-11-27 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/001-checkout-pix/spec.md`

## Summary

Vitrine de produtos digitais com compra via Pix no staging da Juntos Se Faz. O pagamento é gravado como `PENDING` antes de chamar o gateway, com o próprio id como `reference`. O valor sempre vem do produto no banco, em centavos, e só vira decimal dentro do adapter. Toda mudança de status passa por uma máquina de estados e gera um `PaymentEvent`. Esta feature também cria a base do projeto: Express 5 + TypeScript, config validada com Zod, logs com pino, tratador de erros único, `/health`, Prisma, Docker Compose e CI.

A implementação segue as fases do `docs/SPEC.md`: **Fase 1** (base), **Fase 2** (pagamentos no back) e **Fase 3** (páginas). Cada fase termina com revisão do Pedro.

## Technical Context

**Language/Version**: TypeScript 6.0 (strict) sobre Node.js 24 LTS, ESM (research R1, R3)

**Primary Dependencies**: Express 5.3, EJS 7, Zod 4, Prisma 7.10 com `@prisma/adapter-pg`, pino 10 + pino-http 11, helmet 8 (research R2, R14)

**Storage**: PostgreSQL 16 (Docker `postgres:16-alpine`); migrations versionadas em `prisma/migrations`

**Testing**: Vitest 5 + Supertest 7; nock 15 para o gateway (Fase 2); banco de teste separado (`DATABASE_URL_TEST`)

**Target Platform**: servidor Linux em container (Docker); desenvolvimento em Windows/macOS/Linux

**Project Type**: aplicação web monolítica (SSR com EJS + API JSON no mesmo processo)

**Performance Goals**: página de status em até 3 s após o envio (SC-002); escala de demonstração (dezenas de usuários)

**Constraints**: timeout de 8 s por chamada ao gateway; 120 req/min por IP no gateway; nenhum segredo em código ou log; um comando para subir (SC-007)

**Scale/Scope**: 4 páginas, 3 rotas de API, 3 tabelas nesta feature

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

| Princípio                              | Como o plano atende                                                                                                                                                                                                               | Status |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| I. Banco é a fonte da verdade          | Payment gravado antes do gateway; máquina de estados em `status-machine.ts`; `PaymentEvent` em toda transição, na mesma transação                                                                                                 | ✅     |
| II. Centavos e valor do servidor       | `priceCents`/`amountCents` inteiros; conversão só no `juntosefaz.gateway.ts`; o schema do POST não aceita valor                                                                                                                   | ✅     |
| III. Gateway atrás de interface        | `PaymentGateway` em `src/gateways`; o service recebe a interface por injeção; erros do provedor viram `GatewayError` de domínio no adapter                                                                                        | ✅     |
| IV. Segurança por padrão               | env validado no boot; Zod em toda entrada; helmet; redact no pino; token só no adapter. Sessão, CSRF e rate limit de login entram na 002, quando houver conta. O rate limit da criação de pagamento entra na Fase 3 desta feature | ✅     |
| V. Teste antes nas regras de pagamento | máquina de estados, conversão de valor, mapeamento de erros e criação de pagamento com testes escritos antes (marcados em `tasks.md`)                                                                                             | ✅     |
| VI. Simples e no prazo                 | monólito, sem fila, cache ou SPA; stack fixa                                                                                                                                                                                      | ✅     |
| VII. IA documentada                    | entrada em `docs/AI_USAGE.md` ao fim de cada fase                                                                                                                                                                                 | ✅     |

**Re-check pós-design**: o design (data-model, contratos) não introduz nada fora da constituição. Sem violações a justificar.

## Project Structure

### Documentation (this feature)

```text
specs/001-checkout-pix/
├── plan.md              # este arquivo
├── research.md          # decisões técnicas (Fase 0 do Spec Kit)
├── data-model.md        # entidades, enums e máquina de estados
├── quickstart.md        # como subir e validar
├── contracts/
│   ├── http-api.md      # API JSON, /health e chamada ao gateway
│   └── pages.md         # rotas e regras das páginas EJS
├── checklists/
│   └── requirements.md  # qualidade da spec
└── tasks.md             # gerado pelo /speckit-tasks
```

### Source Code (repository root)

```text
src/
├── config/
│   └── env.ts                    # Zod valida process.env no boot
├── lib/
│   ├── logger.ts                 # pino com redação de segredos
│   ├── prisma.ts                 # cria o PrismaClient com o adapter pg
│   └── money.ts                  # centavos ↔ decimal e formatação em BRL (Fase 2)
├── errors/
│   └── app-error.ts              # AppError + fábricas de erros comuns
├── middlewares/
│   ├── error-handler.ts          # converte qualquer erro no formato único
│   └── not-found.ts
├── modules/
│   ├── health/health.routes.ts   # GET /health
│   ├── products/                 # routes, controller, service, repository, schemas (Fase 2)
│   └── payments/                 # routes, controller, service, repository, schemas, status-machine (Fase 2)
├── gateways/                     # payment-gateway.ts, juntosefaz.gateway.ts, gateway.errors.ts (Fase 2)
├── views/                        # layout, partials, pages (Fase 3)
├── public/                       # css, js, img (img já existe)
├── generated/prisma/             # client gerado pelo Prisma (fora do git)
├── app.ts                        # createApp(deps): monta middlewares e rotas
└── server.ts                     # cria dependências reais, listen e desligamento gracioso

prisma/
├── schema.prisma
├── migrations/
└── seed.ts

tests/
├── unit/
└── integration/                  # Fase 2

prisma.config.ts  Dockerfile  docker-compose.yml  .dockerignore
eslint.config.js  .prettierrc.json  tsconfig.json  tsconfig.build.json  vitest.config.ts
.github/workflows/ci.yml
```

**Structure Decision**: projeto único (monólito) com módulos por domínio, como pede a constituição (princípio VI) e o `AGENTS.md`. Cada módulo segue `routes → controller → service → repository`. O controller só traduz HTTP, o service guarda as regras e o repository é o único que fala com o Prisma.

## Fases de implementação

| Fase                  | Entrega                                                                                                                         | Para no fim |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| 1. Base               | TS, lint, Prettier, Express, env, logger, erros, `/health`, Prisma (schema, migration, seed), Docker, Compose, CI               | ✅ revisão  |
| 2. Pagamentos no back | `money`, máquina de estados, adapter com timeout/retry, service, API de produtos e pagamentos, testes unitários e de integração | ✅ revisão  |
| 3. Páginas            | layout EJS, vitrine, detalhe e checkout, status com polling e copiar, rate limit da compra                                      | ✅ revisão  |

## Complexity Tracking

Sem violações da constituição.
