# Validação da feature 003

Usar PostgreSQL 16 descartável, variáveis fictícias e gateway interceptado ou injetado. Nunca usar token real em testes automatizados. O smoke do staging permanece manual e separado.

## Preparação

```powershell
docker compose up -d db
npm ci
npm run prisma:generate
npm run db:deploy
```

Definir `DATABASE_URL_TEST`, `SESSION_SECRET` e `WEBHOOK_SECRET` fictícios no processo de teste. Executar a suíte com `ENABLE_SIMULATOR=true` e repetir a seleção de ausência da rota com `false`.

## Linha de base antes da feature (T002)

Em 28/11/2026, antes de qualquer código da 003, com PostgreSQL 16 descartável em `127.0.0.1`, `DATABASE_URL_TEST`, `SESSION_SECRET` e `WEBHOOK_SECRET` fictícios, gateway interceptado pelo nock e sem staging:

| Projeto     | Arquivos | Testes  | Resultado |
| ----------- | -------- | ------- | --------- |
| unit        | 10       | 185     | Passou    |
| integration | 9        | 75      | Passou    |
| **Total**   | **19**   | **260** | Passou    |

Com as dependências da Fase 1 instaladas por `npm ci`, a contagem ficou igual e lint, typecheck e build passaram. A imagem do `Dockerfile` (Node 24.22.3 Alpine) importou `swagger-ui-express` e `yaml` como ESM.

## Cenários obrigatórios

| Cenário                 | Evidência esperada                                                                                                    |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Assinatura              | Corpo igual + segredo correto aceita; byte, segredo, formato ou tamanho diferente recebe o mesmo 401.                 |
| Idempotência            | Dez envios iguais produzem uma transição e um evento; concorrência também não duplica.                                |
| Transição inválida      | Webhook autêntico responde 200, registra resultado ignorado e preserva status e eventos.                              |
| Referência desconhecida | Responde 200 rejeitado sem criar pagamento.                                                                           |
| Atualização manual      | Dono consulta; mesmo status não cria evento; novo status permitido usa origem `POLL`; segunda consulta rápida dá 429. |
| Cancelamento            | Dono cancela `PENDING`; estado final dá 409; outra conta e legado recebem 404; gateway não é chamado quando inválido. |
| Simulador               | Aprovar, recusar e expirar geram eventos `SIMULATOR`; outra conta recebe 404; flag desligada não monta rota.          |
| Páginas                 | Três formulários usam CSRF, redirecionam 303, exibem aviso e funcionam em 1280 px e 375 px por teclado.               |
| OpenAPI                 | `/docs` e `/openapi.yaml` respondem 200; todas as rotas e erros estão documentados; nenhum segredo aparece.           |
| Regressão               | Cadastro, compra, polling, histórico, linha do tempo e isolamento das features 001–002 continuam verdes.              |

## Comandos de qualidade

```powershell
npm run lint
npm run format:check
npm run typecheck
npm run test:unit
npm run test:integration
npm run build
```

## Demonstração local do webhook

Com a aplicação local e um pagamento próprio existente, o script deve montar o corpo, assinar com o segredo carregado no processo e enviar:

```powershell
npm run webhook:send -- <paymentId> approved
```

O script nunca imprime o segredo. A página do pagamento deve mostrar a mudança e a origem Webhook. A repetição do mesmo evento deve ser ignorada.

## Browser e documentação

Validar login, compra, atualização, cancelamento, os três estados simulados, linha do tempo e `/docs` em 1280 px e 375 px. Usar duas contas para conferir 404 cruzado e salvar capturas finais em `docs/img/` somente na fase de entrega.

## Gateway real

`npm run gateway:smoke` é opcional, manual e só pode ser executado quando houver token novo e autorizado no `.env`. Um token enviado por conversa, log ou issue deve ser revogado e não pode ser reutilizado.

## Resultado da validação final (28/11/2026)

PostgreSQL 16 descartável, segredos fictícios, gateway interceptado pelo nock, sem staging e sem `.env`.

| Verificação                                          | Resultado                                                                                          |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `npm run lint`, `format:check`, `typecheck`, `build` | Passaram                                                                                           |
| Testes unitários                                     | 16 arquivos, 267 testes, todos passaram                                                            |
| Testes de integração                                 | 14 arquivos, 156 testes, todos passaram                                                            |
| Total                                                | 423 testes (linha de base: 260)                                                                    |
| Migração em banco novo pelo Compose                  | 4 migrations aplicadas; `/health`, `/docs`, `/openapi.yaml` com 200                                |
| Migração sobre base da 002                           | `webhook-migration.test.ts`: pagamento aprovado e evento preservados                               |
| Webhook no contêiner                                 | Assinatura inválida 401 e registrada; `webhook:send` → `rejected`, repetição → `ignored_duplicate` |
| Navegador 1280 px                                    | Atualizar (aviso recebe o foco), aprovar simulado, linha do tempo, sem rolagem lateral             |
| Navegador 375 px                                     | Cancelar com confirmação, webhook refletido pelo polling, `/docs` sem erro no console              |
| Varredura de segredos                                | Diff, YAML, HTML e init do Swagger sem token, assinatura ou e-mail real                            |

### Smoke real no staging (28/11/2026)

Executado à mão, com autorização do Pedro para reutilizar o token atual (sem renovar). O `.env` foi carregado só dentro do processo (`node --env-file`), sem exibir o conteúdo.

| Comando                 | Resultado                                                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `npm run gateway:smoke` | 33 de 33 testes reais passaram, incluindo `approve`, `decline`, `expire` e `cancel`; relatório em `docs/gateway/TEST_REPORT.md` |
| `npm run test:smoke`    | 6 de 6 pelo adapter real: criar, consultar, cancelar e simular aprovado, recusado e expirado                                    |

Conferido por comparação no próprio processo: o token não aparece no relatório nem nos testes.

### Capturas oficiais (28/11/2026)

Dez imagens em `docs/img/feature-003-*-{1280,375}.jpg`: ações do pagamento, confirmação de cancelamento, aprovação simulada, aprovação recebida por webhook e `/docs`. Geradas com o Edge headless pelo protocolo DevTools (Node puro, sem dependência nova), contra um servidor local com `createApp`, gateway em memória e banco descartável. Conta, pagamentos e segredo do webhook são fictícios.

Ao gerar a captura de `/docs` em 375 px apareceu um defeito real: o HTML do Swagger UI não tinha `<meta name="viewport">`, e o celular desenhava a página com 980 px. Corrigido em `src/modules/docs/routes.ts`, com teste.
