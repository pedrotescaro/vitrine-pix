# Validação da feature 002

Usar um ambiente de teste descartável com variáveis explícitas, banco exclusivo e credenciais fictícias. As suítes automatizadas simulam a Juntos Se Faz com nock. Os cenários de conta serão executados após a implementação.

## Resultado da Fase 1

- **T001** O `bcrypt` 6.0.0 gerou um hash de custo 12 no Node 24.22.3 Alpine. A comparação aceitou a senha fictícia usada para o hash e recusou a senha incorreta.
- **T002** Em uma cópia do commit de base `17c8afa` criada com `git archive`, `npm run prisma:generate` e `npm test` passaram com PostgreSQL 16 descartável e gateway simulado. Resultado de base de 201 testes em 12 arquivos.
- **T003** Após instalar as dependências, a mesma suíte passou com 201 testes. Lint, Prettier e typecheck passaram. Um arquivo TypeScript temporário confirmou os imports e a composição dos middlewares. `docker build` completou com o Dockerfile do projeto, e um contêiner da imagem final carregou as cinco dependências de produção, validou bcrypt e fechou o store de sessão. O npm da imagem emitiu um aviso sobre os scripts de instalação.

Para reproduzir a regressão, rode `npm ci`, `npm run prisma:generate` e `npm test` em um checkout isolado com `DATABASE_URL_TEST` apontando para um PostgreSQL 16 descartável. Para verificar a imagem, rode `docker build -t vitrine-pix:fase1 .` na raiz desse checkout.

## Resultado da Fase 2

- **Antes da implementação.** Os oito testes novos falharam. A saída mostrou `relation "session" does not exist`, `relation "users" does not exist` e o módulo de sessão ausente. A repetição do teste de atualização, após ajustar a pasta temporária no Windows, confirmou que o schema com as migrações da 001 ainda não criava `users` na segunda aplicação.
- **Depois da implementação.** Os 209 testes passaram em 14 arquivos, incluindo os de preservação da compra e do evento da 001, unicidade de e-mail, integridade da FK, expiração, renovação e cookies. Lint, formatação e TypeScript também passaram.
- **Migração e contêiner.** O Prisma comparou o banco de teste migrado com `prisma/schema.prisma` e respondeu `No difference detected.` A imagem do projeto aplicou a migração ao iniciar com banco vazio. `/health` respondeu 200 e o servidor encerrou com código 0 após receber `SIGTERM`.

Para conferir apenas esta fase, use um PostgreSQL 16 descartável e rode os comandos abaixo no checkout isolado com `DATABASE_URL_TEST` configurada.

```powershell
npm run prisma:generate
npm run test:integration -- tests/integration/session-store.test.ts tests/integration/session-migration.test.ts
```

## Resultado da Fase 3

- **Antes da implementação.** Os 18 testes novos falharam. As rotas de conta retornaram 404, e as verificações unitárias identificaram os módulos de validação ausentes e a necessidade de redigir campos adicionais no log.
- **Depois da implementação.** Os 227 testes passaram em 17 arquivos. Lint, formatação, TypeScript e build Docker passaram. A suíte inclui e-mail duplicado em cadastros simultâneos, a sexta falha de login alternando API e formulário, a rejeição de tipos de conteúdo da API e a invalidação de cookies e tokens antigos.
- **No navegador.** O Chrome com a imagem Docker e um PostgreSQL descartável concluiu cadastro, erro 422 com mensagem junto ao campo, logout e login com retorno interno em 1280 px e 375 px. As telas verificadas conservaram foco por teclado, ficaram dentro da largura disponível e não apresentaram violações automatizadas nos testes de WCAG A/AA do axe.

Para repetir os testes da fase, use um checkout isolado com `DATABASE_URL_TEST` configurada.

```powershell
npm run test:unit -- tests/unit/auth/auth.test.ts
npm run test:integration -- tests/integration/auth.test.ts tests/integration/auth.pages.test.ts
```

## Resultado da Fase 4

- **Antes da implementação.** A seleção de T015–T016 teve 14 falhas e 32 testes preservados passando. As respostas mostraram API e detalhe públicos, compras com `userId` nulo, acesso de outra conta e legado retornando 200, formulário de compra sem CSRF e ausência do retorno autenticado ao produto.
- **Depois da implementação.** Os 46 testes de criação, detalhe e páginas passaram. A suíte completa terminou com 240 testes em 18 arquivos. O teste unitário do polling comprovou que 401 revela “Entrar novamente”, não mostra a ação de recarga e não agenda outra consulta; `isSettled: true` ainda recarrega uma única vez.
- **Segurança e compatibilidade.** A conta vem somente de `res.locals.currentUser`, o preço continua vindo do produto no banco e campos `userId`, `amount` e `amountCents` do body não têm autoridade. API sem sessão recebe 401, POST não JSON recebe 415, página sem sessão recebe 303, CSRF ausente ou inválido recebe 403 e pagamento ausente, legado ou de terceiro recebe o mesmo 404.
- **Navegador e imagem.** O Chrome concluiu login com retorno ao produto, preenchimento editável, compra com Pix simulado, 404 em uma segunda conta e parada do polling após expirar a sessão. Em 1280 px e 375 px, produto e pagamento ficaram dentro da largura e sem violações automatizadas WCAG A/AA do axe. A inspeção encontrou e corrigiu o contraste do breadcrumb. O build TypeScript e a imagem Docker passaram.

Para repetir a seleção da fase, use PostgreSQL 16 descartável, gateway simulado e variáveis fictícias.

```powershell
npm run test:integration -- tests/integration/payments.create.test.ts tests/integration/payments.get.test.ts tests/integration/pages.test.ts
npm run test:unit -- tests/unit/pages/payment-status.test.ts
```

O gateway real não foi chamado e nenhuma credencial real foi usada nesta fase.

## Resultado da Fase 6

- **Qualidade e testes.** Em checkout isolado, sem copiar nem ler `.env`, passaram `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run build`, 185 testes unitários e 75 testes de integração: 260 testes em 19 arquivos. O `npm ci` auditou 450 pacotes sem vulnerabilidades conhecidas.
- **Banco vazio pelo Compose.** `docker compose up --build` construiu a imagem, aplicou as três migrations e deixou aplicação e PostgreSQL saudáveis. `/health` respondeu com aplicação e banco em estado `ok`.
- **Banco da 001 pelo Compose.** Uma base com somente as duas migrations anteriores recebeu um produto, um pagamento sem dono e um evento. A inicialização da aplicação aplicou `20261128013500_users_and_sessions`; o pagamento continuou com `user_id = NULL`, valor de 3990 centavos e seu evento permaneceu presente.
- **Navegador.** Um servidor de validação criado com `createApp`, PostgreSQL descartável e `PaymentGateway` simulado confirmou login, ordem de foco por teclado, 11 compras da primeira conta, apenas uma compra da segunda e 404 ao tentar abrir o pagamento da outra conta. Histórico e linha do tempo não apresentaram rolagem horizontal em 1280 px nem 375 px.
- **Evidências visuais.** As telas de entrada, histórico e linha do tempo foram revisadas e estão em `docs/img/feature-002-{login,historico,linha-do-tempo}-{1280,375}.jpg`.
- **Gateway real.** O smoke real não foi repetido nesta fase porque nenhuma credencial foi autorizada para este ambiente. A automação usou somente o adapter simulado; a validação real anterior continua registrada em `docs/gateway/TEST_REPORT.md`.

Nenhuma variável de ambiente ou comando novo foi necessário na Fase 6. Por isso `.env.example` e `AGENTS.md` não receberam mudanças específicas desta etapa.

## Resultado da Fase 5

- **Antes da implementação.** Os testes de T020–T021 registraram 14 falhas unitárias e 5 falhas de integração. Os módulos ainda não exportavam validação de página nem rótulos de origem, `GET /api/v1/payments` e `/minhas-compras` retornavam 404 e o detalhe não incluía `events[]`. Os 31 testes unitários anteriores da seleção continuaram passando.
- **Depois da implementação.** Os testes focados terminaram com 46 unitários e 13 de integração passando. A suíte completa passou com 260 testes em 19 arquivos, além de lint, Prettier e TypeScript. A imagem Docker foi construída com a nova página.
- **Histórico.** A API e a página listam dez compras por vez com `createdAt DESC, id DESC`, contam somente a conta autenticada e retornam 10/1/0 itens nas páginas 1/2/3 mantendo total 11. Conta vazia e página além do fim têm recuperação para a vitrine ou para a última página disponível.
- **Linha do tempo.** O detalhe projeta somente status anterior, status novo, origem e data. Eventos usam ordem cronológica, priorizam o evento de criação no empate e excluem payload, contato, dono e identificadores internos. As páginas traduzem Criação, API, Webhook, Consulta, Manual e Simulador.
- **No navegador.** Chrome em 1280 px e 375 px confirmou paginação, isolamento entre duas contas, cards responsivos e linha do tempo. As telas ficaram dentro da largura e sem violações automatizadas WCAG A/AA do axe. A inspeção encontrou e corrigiu o contraste do botão de paginação.

Para repetir os testes da fase, use PostgreSQL 16 descartável e variáveis fictícias.

```powershell
npm run test:unit -- tests/unit/payments/payment.schemas.test.ts tests/unit/pages/view-helpers.test.ts
npm run test:integration -- tests/integration/payments.history.test.ts tests/integration/payments.get.test.ts
```

O gateway real não foi chamado e nenhuma credencial real foi usada nesta fase.

## Qualidade e migração

```powershell
npm run lint
npm run format:check
npm run typecheck
npm run test:unit
npm run test:integration
npm test
npm run build
docker compose up --build
```

Para testes de integração, preparar o `DATABASE_URL_TEST` do banco descartável antes de executar os comandos. Rodar o Compose em uma instalação de teste com volume limpo e, separadamente, sobre uma base de teste migrada na 001 com um pagamento legado. Conferir que a migração é aplicada na inicialização, que `/health` responde 200 e que o pagamento existente permanece no banco sem proprietário.

Em cada fase, manter a saída dos testes que falharam primeiro pelo comportamento ausente. Após implementar, executar a mesma seleção e a suíte completa. O relatório de revisão deve listar comandos, resultados e cenários ainda pendentes.

## Cenários no navegador e na API

Servir a aplicação com `createApp` em um processo de teste, usando o banco descartável e um `PaymentGateway` simulado injetado no próprio processo. Assim o navegador recebe um Pix fictício no fluxo de compra. O Compose descrito acima é a validação de migração e saúde.

| Cenário                     | Conferência                                                                                                                              |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Cadastro e sessão           | Criar conta, confirmar que entrou, que `/auth/me` devolve o usuário, e que `vp.sid` mostra `HttpOnly` e `SameSite=Lax`.                  |
| Sessão em produção          | Em ambiente HTTPS de teste, conferir `Secure`. Verificar renovação após atividade e expiração no store com relógio de teste.             |
| Credenciais e limites       | Repetir cadastro com e-mail em caixa diferente, comparar respostas de e-mail desconhecido e senha errada e verificar o sexto login.      |
| Proteção dos formulários    | Exercitar os quatro POSTs com e sem token e repetir com token gerado antes de renovar a sessão. Verificar 415 para POST não JSON na API. |
| Compra e retorno            | Visitante entra a partir do produto e volta ao mesmo item. Nome e e-mail aparecem preenchidos. Compra gera Pix e registro do dono.       |
| Privacidade                 | Criar uma segunda conta em outro perfil e consultar a compra da primeira pela página e pela API. Esperar 404, inclusive para legado.     |
| Paginação e linha do tempo  | Conferir 11 compras próprias, uma de terceiro e eventos fora da ordem de inserção. Validar 10/1/0 itens, total 11 e ordem cronológica.   |
| Logout e sessão expirada    | Após sair, `/api/v1/auth/me` retorna 401 e a página protegida redireciona 303. O polling deixa de consultar ao perder a sessão.          |
| Acessibilidade e evidências | Repetir o fluxo em 1280 px e 375 px, conferir ordem de foco e salvar imagens de entrada, histórico e detalhe com eventos.                |

Use `/api/v1/auth/me` para a rota completa de conta. Com credencial de staging disponível e autorizada para verificação manual, `npm run gateway:smoke` confirma o adapter existente. Registrar como não executado quando a credencial estiver indisponível. A CI usa somente o gateway simulado.
