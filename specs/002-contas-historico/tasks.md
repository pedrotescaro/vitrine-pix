# Tarefas da feature 002 · Contas e histórico de compras

**Entradas** [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contratos](contracts/) e [quickstart.md](quickstart.md).

Cada tarefa só recebe `[x]` com evidência de conclusão. Em cada fase de implementação, executar os testes indicados primeiro, registrar a falha esperada e rodar de novo após o código. Ao fechar a fase, apresentar alterações, comandos, decisões e pendências para revisão do Pedro.

## Fase 1 · Preparação

- [x] T001 Validar o candidato bcrypt com hash e comparação em `node:24-alpine`, usando ambiente descartável. Revalidar versões publicadas e testes de tipos do store se necessário, escolher versões exatas e registrar resultado em `docs/DECISIONS.md` antes de instalar. Se bcrypt nativo falhar, comprovar a alternativa `bcryptjs` no mesmo cenário.
- [x] T002 Preparar o ambiente isolado com PostgreSQL de teste, variáveis fictícias e gateway simulado. Registrar resultado de base com os testes da 001 conforme `specs/002-contas-historico/quickstart.md`.
- [x] T003 Adicionar apenas as dependências justificadas em `research.md`, com versões exatas em `package.json` e `package-lock.json`, e validar a resolução TypeScript e a instalação na imagem alvo.

Evidências dos três itens em [quickstart.md](quickstart.md#resultado-da-fase-1) e versões escolhidas em [docs/DECISIONS.md](../../docs/DECISIONS.md).

## Fase 2 · Banco e infraestrutura de sessão

- [x] T004 Escrever e rodar `tests/integration/session-store.test.ts` e `tests/integration/session-migration.test.ts` para esquema do store, escrita e leitura de sessão, expiração, `touch` e preservação de um pagamento legado ao migrar uma base da 001. Registrar as falhas iniciais. (RF-002, RF-008)
- [x] T005 Atualizar `prisma/schema.prisma` e criar migração versionada conforme `data-model.md`, para `User.id`, `User.name`, `User.email`, `User.passwordHash`, `User.createdAt`, `Session.sid`, `Session.sess`, `Session.expire` e `Payment.userId`. Manter FK opcional com `Restrict`, índice registrado, `NULL` legado e unicidade do e-mail. (RF-001, RF-002, RF-008)
- [x] T006 Criar módulo de sessão em `src/modules/auth/`, injetar store em `src/app.ts` e montar `connect-pg-simple` com `conString` no `src/server.ts`. Fechar o store no encerramento. Conferir atributos de cookie e renovação no PostgreSQL de teste. (RF-002)
- [x] T007 Atualizar `tests/integration/setup.ts` para limpar sessões e usuários, e `tests/integration/helpers.ts` para montar o store de teste e disponibilizar `createUser()`. Validar os testes da fundação e os testes existentes. (CA-005)

[Evidências da Fase 2](quickstart.md#resultado-da-fase-2).

## Fase 3 · US1, cadastro e sessão (P1)

**Aceite independente** Cadastrar, entrar, consultar a conta, sair e confirmar que a sessão anterior deixou de funcionar.

- [x] T008 [P] [US1] Escrever testes em `tests/unit/auth/` para schemas de cadastro e login, nome e e-mail, regra e bytes da senha, hash e comparação, sanitização de `next` e redação de senha/hash no logger. (RF-001, RF-002, RF-005)
- [x] T009 [P] [US1] Escrever testes em `tests/integration/auth.test.ts` para cadastro, duplicidade com caixa diferente e concorrência, credenciais inválidas com resposta idêntica, limite compartilhado entre canais, cadastro limitado, ciclo de sessão, cookies, renovação do ID e logout. Testar 415 nos POSTs JSON de autenticação. (RF-001 a RF-005, RF-012)
- [x] T010 [P] [US1] Escrever testes em `tests/integration/auth.pages.test.ts` para formulários, erros, retorno interno, sessão anônima, tokens ausentes e inválidos, rotação após autenticação, navegação e saída. (RF-004 a RF-006, CA-003)
- [x] T011 [US1] Rodar os testes T008–T010 e registrar as falhas esperadas antes de alterar o comportamento da aplicação.
- [x] T012 [US1] Criar schemas, hash bcrypt, comparação com hash fictício, repositório e serviço em `src/modules/auth/`. Normalizar e-mail, validar nome e senha, mapear conflito de unicidade e publicar só o DTO de conta. Ver `data-model.md` para `User.name`, `User.email` e `User.passwordHash`. (RF-001 a RF-003)
- [x] T013 [US1] Criar middlewares em `src/middlewares/` para sessão autenticada, guarda de páginas e API, filtro JSON, CSRF e limites compartilhados. Traduzir `invalidCsrfTokenError` para `AppError` 403 para o tratamento HTML existente. Persistir sessão anônima para os formulários, salvar a sessão regenerada no cadastro/login, destruir na saída e validar `next` no uso. (RF-002 a RF-005)
- [x] T014 [US1] Ligar rotas de autenticação e conta em `src/modules/auth/` e `src/app.ts`. Criar `src/views/pages/{register,login}.ejs` e partials de navegação e CSRF em `src/views/partials/`. Preservar dados dos formulários e garantir mensagens acessíveis. Incorporar `loginAgent()` e `getCsrfToken(agent, path)` em `tests/integration/helpers.ts` a partir dos testes desta fase. Rodar T008–T010 e registrar resultados. (RF-004 a RF-006, RF-012)

[Evidências da Fase 3](quickstart.md#resultado-da-fase-3). O link “Minhas compras” entra no cabeçalho quando a rota de histórico estiver disponível na Fase 5.

## Fase 4 · US2, compra protegida (P1)

**Aceite independente** Uma sessão compra pelo valor do catálogo e acompanha o pagamento. Outra sessão recebe 404 no detalhe.

- [x] T015 [P] [US2] Ampliar `tests/integration/payments.create.test.ts` e `payments.get.test.ts` para falta de sessão, body sem autoridade sobre preço ou dono, 415 no POST não JSON, dois proprietários, legado e compatibilidade de `isSettled`. Preservar os cenários da 001. (RF-004, RF-005, RF-007 a RF-009)
- [x] T016 [P] [US2] Ampliar `tests/integration/pages.test.ts` para convite de login, retorno ao produto, preenchimento editável, compra com e sem CSRF, 404 de terceiro/legado e redirecionamento sem sessão. Preservar testes de erro e acompanhamento. (RF-004 a RF-009)
- [x] T017 [US2] Rodar T015–T016 e registrar a falha esperada antes de implementar compra com dono.
- [x] T018 [US2] Atualizar `src/modules/payments/` para associar `Payment.userId` da sessão a toda compra, preservar `Payment.amountCents` do servidor, filtrar detalhe por `id` e `userId` na consulta e manter eventos e tratamento de erro. Aplicar guardas a GET/POST e JSON ao POST da API. (RF-004, RF-005, RF-007 a RF-009)
- [x] T019 [US2] Atualizar `src/modules/pages/`, `src/views/pages/{product,payment-status}.ejs` e `src/public/js/payment-status.js` para fluxo autenticado, CSRF na compra, redirecionamento e sessão expirada. Preservar o polling com `isSettled`, o código Pix e o link da tentativa com falha. Rodar T015–T016 e os demais testes de checkout. (RF-004 a RF-009)

## Fase 5 · US3, histórico e linha do tempo (P2)

**Aceite independente** Com dados de teste de duas contas, listar apenas as compras próprias e exibir seus eventos na ordem definida.

- [x] T020 [P] [US3] Escrever testes unitários em `tests/unit/payments/` e `tests/unit/pages/view-helpers.test.ts` para validação de página e rótulos da origem, incluindo criação e consulta. (RF-010, RF-011)
- [x] T021 [P] [US3] Escrever testes de integração em `tests/integration/payments.history.test.ts` para 10/1/0 itens, totais, contagem por dono, histórico vazio, ordem dos eventos, criação primeiro em caso de empate de horário e exclusão de dados internos, cobrindo API e páginas. (RF-010 a RF-012, CA-004)
- [x] T022 [US3] Rodar T020–T021 e registrar as falhas esperadas antes de implementar histórico e eventos no detalhe.
- [x] T023 [US3] Implementar paginação e projeções em `src/modules/payments/`. Usar `Payment.createdAt` e `id` na ordenação, filtro por dono também na contagem e `PaymentEvent.fromStatus`, `PaymentEvent.toStatus`, `PaymentEvent.source` e `PaymentEvent.createdAt` na leitura do detalhe. Adicionar `GET /api/v1/payments` e `events[]` no detalhe. (RF-010 a RF-012)
- [x] T024 [US3] Implementar `GET /minhas-compras` em `src/modules/pages/`, criar `src/views/pages/purchase-history.ejs` e integrar os eventos ao detalhe. Traduzir origens em `view-helpers.ts`, com estados vazios, paginação acessível e formatação da 001. Rodar T020–T021. (RF-006, RF-010, RF-011)

## Fase 6 · Validação e documentação

- [x] T025 Executar lint, Prettier, typecheck, build, testes unitários e de integração, e aplicar migração pelo Compose em banco novo e banco com dados da 001. Executar smoke do gateway somente de forma manual e quando houver credencial autorizada. Guardar resultados em `specs/002-contas-historico/quickstart.md`. (CA-002 a CA-005)
- [x] T026 Validar no navegador o fluxo completo em 1280 px e 375 px, foco por teclado e isolamento entre duas contas. Usar servidor de teste com `PaymentGateway` simulado no próprio processo, via `createApp`. Salvar imagens do login, histórico e linha do tempo em `docs/img/`. (CA-001, CA-002)
- [x] T027 Atualizar `README.md`, `docs/DECISIONS.md`, `docs/AI_USAGE.md` e contratos com resultados e escolhas efetivas. Atualizar `.env.example` somente se uma variável nova for necessária e `AGENTS.md` se houver comando novo. Conferir diff e registrar revisão. (CA-005)

## Ordem e dependências

Fases 1 → 2 → 3 → 4 → 5 → 6. A US1 entrega os meios de autenticação usados pela US2. A US3 reaproveita os filtros por dono e o detalhe da US2. Os testes T008–T010, T015–T016 e T020–T021 podem ser escritos em paralelo dentro da fase respectiva, em arquivos diferentes. A saída dos testes em falha antecede a implementação de cada história.
