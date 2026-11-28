# Tarefas da feature 003 · Webhook, reconciliação e simulador

**Entradas**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contratos](contracts/) e [quickstart.md](quickstart.md).

Cada tarefa só recebe `[x]` com evidência de conclusão. Em cada fase de implementação, executar os testes indicados primeiro, registrar a falha esperada e rodar novamente após o código. Ao fechar a fase, apresentar alterações, comandos, decisões e pendências para revisão do Pedro.

## Fase 1 · Preparação

- [x] T001 Validar `swagger-ui-express` 5.0.1, `@types/swagger-ui-express` 4.1.8 e `yaml` 2.9.1 com Node.js 24 e TypeScript 6 em ambiente descartável. Confirmar as versões publicadas, a resolução ESM/tipos e registrar em `docs/DECISIONS.md` o motivo das dependências e a alternativa sem elas antes de instalar. (RF-016, RF-017)
- [x] T002 Preparar PostgreSQL de teste, variáveis fictícias e `PaymentGateway` simulado. Rodar a base completa atual sem staging e registrar contagem e resultado inicial em `specs/003-webhook-reconciliacao/quickstart.md`. (SC-008)
- [x] T003 Adicionar somente as dependências validadas por T001, com versões exatas em `package.json` e `package-lock.json`; validar instalação, importação ESM, tipos e build na imagem alvo. (RF-016, RF-017)

## Fase 2 · Fundação de auditoria e gateway

- [x] T004 Escrever `tests/integration/webhook-migration.test.ts` para aplicar a migração em banco novo e em base da 002 com pagamentos e eventos, comprovando preservação dos dados, unicidade idempotente, FK opcional e índices. Rodar e registrar a falha inicial. (RF-003, RF-004)
- [x] T005 Atualizar `prisma/schema.prisma` e criar migração versionada em `prisma/migrations/<timestamp>_webhook_deliveries/migration.sql`. Implementar exatamente `data-model.md#webhookdelivery-webhook_deliveries`: `WebhookDelivery.id`, `WebhookDelivery.eventId`, `WebhookDelivery.paymentId`, `WebhookDelivery.signatureValid`, `WebhookDelivery.status`, `WebhookDelivery.receivedAt` e `WebhookDelivery.processedAt`; implementar os valores de `data-model.md#webhookdeliverystatus`; aplicar o índice único parcial de `eventId` definido no modelo, índice em `paymentId, receivedAt` e FK `onDelete: SetNull`. (RF-003, RF-004)
- [x] T006 [P] Escrever testes unitários em `tests/unit/gateways/payment-gateway.test.ts` para o contrato de consulta, cancelamento e simulação, incluindo estados desconhecidos e falhas sanitizadas. Rodar e registrar a falha inicial. (RF-008, RF-010, RF-012, RF-015)
- [x] T007 [P] Estender `src/gateways/payment-gateway.ts`, `src/gateways/juntosefaz.gateway.ts` e os fakes em `tests/` com consulta, cancelamento e `simulate`, usando somente os endpoints e campos documentados em `docs/gateway/juntosefaz.md`; manter conversão e erros do provedor confinados ao adapter. Rodar T006 e os testes existentes do gateway. (RF-008, RF-010, RF-012, RF-015)
- [x] T008 Atualizar `tests/integration/setup.ts` e `tests/integration/helpers.ts` para limpar `WebhookDelivery`, criar notificações e injetar respostas determinísticas do gateway, sempre com segredos fictícios. Rodar T004 e a suíte existente. (SC-008)

## Fase 3 · US1, notificações confiáveis (P1)

**Aceite independente**: enviar notificações válidas, inválidas, repetidas, concorrentes e fora de ordem; somente a primeira transição permitida altera pagamento e evento, e cada recebimento tem resultado auditável.

- [x] T009 [P] [US1] Escrever testes unitários em `tests/unit/webhooks/signature.test.ts` e `tests/unit/webhooks/schemas.test.ts` para HMAC SHA-256 hexadecimal sobre bytes brutos, comparação em tempo constante, assinatura malformada, payload, identificador e impressão estável quando o identificador faltar. (RF-001 a RF-003, RF-017)
- [x] T010 [P] [US1] Escrever `tests/integration/webhooks.test.ts` para assinatura válida e inválida, corpo acima de 32 KB, JSON inválido, referência ausente/desconhecida, pagamento legado, transição válida/impossível, evento repetido dez vezes e duas cópias concorrentes. Conferir uma linha por recebimento, inclusive em concorrência, e que uma assinatura inválida anterior não consome a chave. Conferir auditoria, ausência de evento duplicado, resposta uniforme e tempo abaixo de um segundo sem chamadas reais. (RF-001 a RF-006, RF-011, RF-015; SC-001 a SC-003, SC-008)
- [x] T011 [US1] Rodar T009–T010 e registrar as falhas esperadas antes de implementar o webhook.
- [x] T012 [US1] Criar `src/modules/webhooks/{signature,schemas,repository,service}.ts` para validar bytes brutos, derivar a chave idempotente, verificar a assinatura antes de confiar no corpo e persistir a entrega. Aplicar pagamento e `PaymentEvent.source=WEBHOOK` na mesma transação com condição no estado anterior; em conflito no índice parcial, gravar a tentativa `IGNORED_DUPLICATE` e confirmar o recebimento. Nunca persistir assinatura, segredo ou corpo bruto. (RF-001 a RF-005, RF-011, RF-015)
- [x] T013 [US1] Criar `src/modules/webhooks/{controller,routes}.ts` e `src/middlewares/raw-body.ts`; montar a rota exata do webhook em `src/app.ts` antes de `express.json`, com `express.raw`, limite de 32 KB, cabeçalho `x-signature` e respostas do contrato `contracts/http-api.md`. Rodar T009–T010 e a regressão de checkout. (RF-001 a RF-006, RF-015)

## Fase 4 · US2, verificar e cancelar a própria compra (P1)

**Aceite independente**: uma conta consulta e cancela o próprio pagamento pendente; outra conta e pagamentos legados recebem o mesmo 404, e ações inválidas não chamam o gateway.

- [x] T014 [P] [US2] Escrever testes unitários em `tests/unit/payments/actions.test.ts` para UUID, transições de consulta e cancelamento, mesmo estado sem evento, estado desconhecido, erro sanitizado e limite de uma verificação por pagamento e conta a cada dez segundos. (RF-007 a RF-011, RF-015)
- [x] T015 [P] [US2] Escrever `tests/integration/payments.actions.test.ts` para API e `tests/integration/pages.actions.test.ts` para formulários: sessão, JSON/CSRF, proprietário, outra conta, legado, ausente, pendente, estado final, corrida otimista, mesmo estado, erro do gateway, 404 uniforme, 409 e 429 compartilhado entre API e página. (RF-007 a RF-011, RF-014, RF-015; SC-004, SC-005, SC-008)
- [x] T016 [US2] Rodar T014–T015 e registrar as falhas esperadas antes de implementar as ações.
- [x] T017 [US2] Atualizar `src/modules/payments/{schemas,repository,service}.ts` para carregar sempre por `id` e `userId`, validar estado antes do adapter, consultar ou cancelar pelo `gatewayPaymentId` e aplicar somente transições permitidas com trava no estado anterior. Seguir `data-model.md` para `Payment.status`, `Payment.gatewayPaymentId` e `PaymentEvent.source`. Criar exatamente um evento `POLL` ou `MANUAL` quando houver mudança; mesmo estado é sucesso sem evento. (RF-007, RF-008, RF-010, RF-011, RF-015)
- [x] T018 [US2] Criar limite compartilhado por usuário e pagamento em `src/middlewares/rate-limit.ts` e ligar rotas de atualizar/cancelar em `src/modules/payments/{controller,routes}.ts`, preservando os contratos JSON, 404 uniforme, 409, 429 e `AppError`. (RF-007 a RF-010, RF-015)
- [x] T019 [US2] Ligar formulários POST/303/GET em `src/modules/pages/{controller,routes}.ts` e `src/views/pages/payment-status.ejs`, com CSRF, verificação e cancelamento visíveis somente quando aplicáveis, aviso acessível, retorno de foco e no máximo duas ações visíveis. Rodar T014–T015 e a regressão de pagamentos. (RF-007, RF-010, RF-014; SC-004, SC-005)

## Fase 5 · US3, modo de demonstração (P2)

**Aceite independente**: com o modo ligado, três pagamentos pendentes próprios chegam a aprovado, recusado e expirado; com o modo desligado, rota e controles não existem.

- [x] T020 [P] [US3] Escrever testes unitários em `tests/unit/payments/simulator.test.ts` para os três resultados permitidos, estado inicial pendente, retorno desconhecido, gateway indisponível e ausência funcional quando `ENABLE_SIMULATOR=false`. (RF-012, RF-013, RF-015)
- [x] T021 [P] [US3] Ampliar `tests/integration/payments.actions.test.ts` e `tests/integration/pages.actions.test.ts` para modo ligado/desligado, proprietário/terceiro/legado, CSRF/JSON, repetição, transição impossível e evento único com origem `SIMULATOR`. (RF-007, RF-011 a RF-015; SC-005, SC-006, SC-008)
- [x] T022 [US3] Rodar T020–T021 e registrar as falhas esperadas antes de implementar o simulador.
- [x] T023 [US3] Implementar simulação em `src/modules/payments/{schemas,service,controller,routes}.ts` usando `PaymentGateway.simulate`, somente para pagamento pendente do dono e somente quando `ENABLE_SIMULATOR=true`; aplicar a transição com trava otimista e evento `SIMULATOR`. Quando desligado, não montar a entrada. (RF-012, RF-013, RF-015)
- [x] T024 [US3] Adicionar formulário progressivo de demonstração em `src/modules/pages/{controller,routes}.ts` e `src/views/pages/payment-status.ejs`, ausente quando desabilitado, com CSRF, rótulos acessíveis e retorno de foco. Rodar T020–T021 e comprovar os três resultados na linha do tempo. (RF-012 a RF-014; SC-006)

## Fase 6 · US4, referência navegável da API (P3)

**Aceite independente**: abrir `/docs` sem sessão e localizar todas as rotas, entradas, requisitos de acesso, sucessos e erros sem qualquer segredo real.

- [x] T025 [P] [US4] Escrever `tests/integration/docs.test.ts` para `/docs` e `/openapi.yaml`: acesso público, MIME, YAML válido, esquemas de sessão e assinatura, exemplos fictícios, erros padronizados e cobertura de 100% das rotas registradas. (RF-016, RF-017; SC-007, SC-008)
- [x] T026 [US4] Rodar T025 e registrar a falha esperada antes de implementar a documentação.
- [x] T027 [US4] Criar `docs/openapi.yaml` com todas as rotas existentes, schemas, requisitos de sessão/CSRF/assinatura, entradas, respostas e principais erros; usar somente exemplos fictícios e marcar ações mutáveis sem execução automática. (RF-016, RF-017; SC-007)
- [x] T028 [US4] Instalar a interface no Express em `src/modules/docs/routes.ts` e `src/app.ts`, servindo `/docs` e `/openapi.yaml` com política de conteúdo compatível. Rodar T025 e conferir navegação por teclado e ausência de credenciais no HTML e no YAML. (RF-016, RF-017; SC-007)

## Fase 7 · Validação e documentação final

- [x] T029 Criar `scripts/webhook-send.ts` com payload e segredo exclusivamente fictícios, adicionar o comando correspondente em `package.json` e documentar uso seguro. Nunca ler nem imprimir o token do gateway. (RF-017, SC-008)
- [x] T030 Executar lint, Prettier, typecheck, build, testes unitários e de integração. Aplicar a migração pelo Compose em banco novo e em cópia com dados da 002; executar smoke real somente de forma manual com credencial renovada e autorizada. Guardar resultados em `specs/003-webhook-reconciliacao/quickstart.md`. (SC-001 a SC-003, SC-005, SC-008)
- [ ] T031 Validar no navegador em 1280 px e 375 px o webhook refletido na página, atualizar, cancelar, os três resultados simulados e `/docs`; conferir teclado, foco, mensagens, contraste e isolamento entre duas contas. Salvar evidências em `docs/img/`. (RF-014, RF-016; SC-004 a SC-007)
  - Parcial em 28/11: no navegador embutido conferi atualizar (aviso recebe o foco), aprovar simulado, cancelar com confirmação em 375 px, webhook refletido pelo polling e `/docs` sem erro no console. Capturas oficiais salvas em `docs/img/feature-003-*` (1280 px e 375 px). Ainda não conferidos no navegador: navegação só por teclado, recusar e expirar pela tela e duas contas (recusar, expirar e o isolamento entre contas estão cobertos pelos testes de integração).
- [x] T032 Fazer varredura de segredos no diff, nos logs de teste, em `docs/openapi.yaml`, `docs/img/` e artefatos. Confirmar que token, assinatura, corpo bruto e respostas internas não aparecem. (RF-002, RF-015, RF-017; SC-008)
- [x] T033 Atualizar `README.md`, `docs/DECISIONS.md`, `docs/AI_USAGE.md`, `docs/gateway/TEST_REPORT.md` quando houver smoke autorizado e os contratos com os resultados efetivos. Atualizar `.env.example` somente se uma variável nova for necessária e `AGENTS.md` se houver comando novo. Conferir o diff final sem tocar em `.env`. (RF-016, RF-017)

## Ordem e dependências

Fases 1 → 2 → 3 → 4 → 5 → 6 → 7. A fundação bloqueia todas as histórias. A US1 entrega auditoria e o caminho assinado; a US2 entrega as ações reais; a US3 reutiliza a mesma aplicação transacional; a US4 só fecha depois que os contratos HTTP estiverem estáveis. Os testes marcados `[P]` podem ser escritos em paralelo por usarem arquivos diferentes, mas cada fase deve mostrar as falhas antes da implementação. Ao terminar cada fase, parar para revisão do Pedro conforme `AGENTS.md`.
