# Plano de implementação · Webhook, reconciliação e simulador

**Branch**: `003-webhook-reconciliacao` | **Data**: 28/11/2026 | **Spec**: [spec.md](spec.md)

**Entrada**: especificação em `specs/003-webhook-reconciliacao/spec.md` e decisões já registradas em `docs/SPEC.md`, `docs/DECISIONS.md` e `docs/gateway/juntosefaz.md`.

## Summary

Acrescentar quatro caminhos controlados para acompanhar pagamentos: webhook autenticado e idempotente, consulta manual ao gateway, cancelamento do pagamento pendente e simulador de estados finais. Todas as mudanças reutilizam a máquina de estados e o evento transacional atuais. A entrega também publica o contrato completo da API em uma interface OpenAPI local.

O webhook recebe o corpo bruto antes dos parsers globais, verifica a assinatura, valida o payload e registra cada recebimento e usa um índice único parcial para processar cada evento autêntico uma vez. Ações do comprador continuam filtradas pelo dono. O adapter ganha uma operação explícita de simulação, sem levar detalhes da Juntos Se Faz para o serviço. A interface EJS usa formulários protegidos por CSRF e funciona sem JavaScript.

## Technical Context

**Language/Version**: Node.js 24 LTS, TypeScript 6 estrito, ESM

**Primary Dependencies**: Express 5, EJS, Prisma 7, Zod 4, pino, express-session, csrf-csrf e express-rate-limit; adicionar `swagger-ui-express` 5.0.1, `yaml` 2.9.1 e tipos 4.1.8 somente para a documentação OpenAPI

**Storage**: PostgreSQL 16; nova tabela `webhook_deliveries` e enum de resultado, preservando `payments` e `payment_events`

**Testing**: Vitest 5, Supertest, nock, PostgreSQL descartável e validação em navegador com gateway injetado

**Target Platform**: servidor Linux em Docker; desenvolvimento e validação também em Windows

**Project Type**: aplicação web SSR e API HTTP no mesmo processo Express

**Performance Goals**: responder webhook autêntico em menos de 1 segundo; rejeitar duplicidade sem nova transição; manter o restante das páginas dentro dos tempos atuais

**Constraints**: corpo máximo de 32 KB, assinatura sobre bytes brutos, comparação em tempo constante, uma atualização por pagamento a cada 10 segundos, controle por dono com 404 uniforme, nenhuma chamada real na suíte automatizada, nenhum segredo em logs ou documentos

**Scale/Scope**: uma nova entidade, quatro ações HTTP de negócio, três formulários progressivos na página de pagamento, um script local de webhook e documentação das rotas atuais

## Constitution Check

### Antes da pesquisa

| Princípio                       | Como o plano atende                                                                                                               | Status |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------ |
| I. Banco como fonte da verdade  | Toda mudança passa pela máquina local, trava otimista e evento transacional; resposta do staging nunca substitui o banco à força. | PASS   |
| II. Dinheiro em centavos        | A feature não aceita nem altera valores; continua usando o pagamento persistido.                                                  | PASS   |
| III. Gateway atrás de interface | Consulta, cancelamento e simulação passam por `PaymentGateway`; o serviço desconhece URLs do provedor.                            | PASS   |
| IV. Segurança por padrão        | Corpo bruto assinado, comparação em tempo constante, Zod, CSRF, sessão, 404 por dono, rate limit e redação de logs.               | PASS   |
| V. Testes antes das regras      | Assinatura, idempotência, transições, ações e rotas são escritos e vistos falhando antes da implementação.                        | PASS   |
| VI. Simples e entregável        | Um processo, uma tabela, sem fila; processamento síncrono suficiente para o limite de 1 segundo.                                  | PASS   |
| VII. IA documentada             | Cada fase atualiza `docs/AI_USAGE.md`, decisões e roteiro de validação.                                                           | PASS   |

Não há exceções à constituição.

### Depois do desenho

O modelo, os contratos e o quickstart mantêm os sete princípios. O contrato do webhook não depende do CRUD simulado do provedor; a documentação OpenAPI usa somente exemplos fictícios. As duas dependências de produção novas atendem a uma exigência explícita do desafio e suas alternativas estão registradas em [research.md](research.md).

## Project Structure

### Documentation (this feature)

```text
specs/003-webhook-reconciliacao/
├── spec.md, plan.md, research.md, data-model.md e quickstart.md
├── checklists/requirements.md
├── contracts/{http-api,pages}.md
└── tasks.md
```

### Source Code (repository root)

```text
docs/openapi.yaml
prisma/schema.prisma
prisma/migrations/<timestamp>_webhook_deliveries/
scripts/webhook-send.ts

src/
├── app.ts e server.ts
├── gateways/{payment-gateway,juntosefaz.gateway}.ts
├── middlewares/{raw-body,rate-limit}.ts
├── modules/
│   ├── payments/{controller,repository,routes,schemas,service}.ts
│   ├── webhooks/{controller,repository,routes,schemas,service,signature}.ts
│   └── pages/{controller,routes,view-helpers}.ts
├── views/pages/payment-status.ejs
└── public/css/app.css

tests/
├── unit/{gateways,payments,webhooks}/
├── integration/{payments.actions,webhooks,docs,pages}.test.ts
└── smoke/ (permanece opcional e separado)
```

**Structure Decision**: manter a aplicação única das features anteriores. O módulo `webhooks` isola autenticação e idempotência; `payments` continua dono das transições iniciadas pela conta; `pages` apenas adapta formulários para os mesmos serviços.

## Complexity Tracking

Não há violações que exijam justificativa.
