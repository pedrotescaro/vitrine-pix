# Research: Checkout Pix (001)

Fase 0 do `/speckit-plan`. Cada item: decisão, motivo e alternativas. Versões conferidas no npm em 27/11/2026.

## R1. Versão do TypeScript

- **Decisão**: TypeScript **6.0.x**.
- **Motivo**: o TypeScript 7.0 (reescrito em Go) acabou de sair e o `typescript-eslint` 8.74 só aceita `typescript >=4.8.4 <6.1.0`. Com o 7, o lint com regras que usam tipos quebraria.
- **Alternativas**: TS 7.0 (sem suporte do typescript-eslint ainda); TS 5.x (funciona, mas é uma versão para trás sem motivo).

## R2. Prisma 7 (versão e forma de conexão)

- **Decisão**: `prisma` e `@prisma/client` **7.10.1**, com o gerador `prisma-client` (saída em `src/generated/prisma`, ESM) e o driver adapter `@prisma/adapter-pg`. Configuração em `prisma.config.ts`.
- **Motivo**: a tag `latest` do pacote `prisma` aponta para uma versão release candidate (`8.0.0-rc.36`). Em projeto de avaliação, uso a última estável (7.10.1, igual ao client). No Prisma 7 o client conversa com o banco por um driver adapter em vez do motor binário antigo: a imagem Docker fica menor e não depende de OpenSSL.
- **Alternativas**: Prisma 8 RC (instável); Prisma 6 com `prisma-client-js` (já é a geração anterior); SQL puro com `pg` (mais código e sem migrations versionadas).

## R3. Módulos ESM e execução em desenvolvimento

- **Decisão**: `"type": "module"`, `module`/`moduleResolution` = `NodeNext`, imports com extensão `.js`. Desenvolvimento com `tsx watch`; produção com `tsc` gerando `dist/` e `node dist/server.js`.
- **Motivo**: ESM é o padrão atual do Node, e o gerador novo do Prisma produz ESM. O `tsx` roda TypeScript direto, sem build, no desenvolvimento. Em produção roda JavaScript compilado, sem custo de transpilar ao subir.
- **Alternativas**: CommonJS (legado); `ts-node` (mais lento e com mais atrito em ESM); `node --experimental-strip-types` (não reescreve os imports `.js` → `.ts` nem aceita todos os recursos de TS).

## R4. Validação da configuração (env) no boot

- **Decisão**: Zod 4 valida `process.env` em `src/config/env.ts`. Se algo faltar, o processo sai com a lista de campos inválidos (sem imprimir valores). Em `production` também recusa os valores de exemplo do `.env.example` (`troque-por-...`).
- **Motivo**: FR-022 e o princípio IV. É melhor falhar no boot do que no meio de uma compra.
- **Exceção consciente**: `JUNTOSEFAZ_TOKEN` é obrigatório só em `production`. Em desenvolvimento e teste pode ficar vazio, para quem avalia conseguir subir o app e navegar antes de criar o token. Nesse caso o boot registra um aviso e a criação de pagamento responde `gateway_unavailable`.
- **Alternativas**: `dotenv` + checagem manual (sem tipagem); `envalid` (mais uma dependência; o Zod já está na stack).

## R5. Carregamento do `.env`

- **Decisão**: `process.loadEnvFile()` nativo do Node (desde a 20.12), chamado só se o arquivo `.env` existir. No Docker as variáveis vêm do Compose.
- **Motivo**: dispensa o pacote `dotenv`.
- **Alternativas**: `dotenv` (dependência a mais); `node --env-file` (quebra se o arquivo não existir, ruim para CI e Docker).

## R6. Logs

- **Decisão**: `pino` + `pino-http`, com `redact` em `req.headers.authorization`, `req.headers.cookie`, `res.headers["set-cookie"]` e qualquer campo `*.token`, `*.password`, `*.secret`. `pino-pretty` só em desenvolvimento (devDependency). Em produção e no Docker, JSON puro.
- **Motivo**: logs estruturados e baratos, sem vazar credenciais (FR-019, SC-008).
- **Alternativas**: `console.log` (sem estrutura nem redação); `winston` (mais pesado).

## R7. Formato de erro e tratamento central

- **Decisão**: classe `AppError` (status HTTP, `code`, mensagem amigável em português, `details` opcional) e um middleware `errorHandler` único que converte:
  - `AppError` → status e corpo próprios;
  - `ZodError` → 400 `validation_error` com `details: [{ field, message }]`;
  - JSON malformado ou corpo grande demais → 400 `invalid_request`;
  - qualquer outro erro → 500 `internal_error`, com log completo e sem stack na resposta.

  Mais um `notFound` para rotas inexistentes (404 `not_found`). Corpo sempre `{ "error": { "code", "message", "details" } }`.

- **Motivo**: FR-018 e o padrão da constituição. O Express 5 já repassa erros de handlers `async` ao `errorHandler`, sem precisar de wrapper.
- **Fase 3**: o mesmo handler vai renderizar a página de erro EJS quando a requisição pedir HTML.

## R8. Verificação de saúde

- **Decisão**: `GET /health` executa `SELECT 1` pelo Prisma. Responde 200 `{ status: "ok", checks: { database: "ok" }, uptime }` ou 503 `{ status: "error", checks: { database: "down" } }`. Fica fora de `/api/v1` porque é para infraestrutura (Docker, Render, CI).
- **Motivo**: FR-020. O healthcheck do Docker e a plataforma de deploy usam a mesma rota.

## R9. Testabilidade (fábrica de app e injeção de dependência)

- **Decisão**: `createApp(deps)` monta o Express recebendo `{ prisma, logger }`. `server.ts` cria as dependências reais e chama `listen`. Nos testes, Supertest chama o app direto, sem abrir porta, e dá para passar um "prisma falso" para simular banco fora do ar.
- **Motivo**: testes rápidos e isolados; é o mesmo princípio de inversão de dependência usado no `PaymentGateway`.

## R10. Lint e formatação

- **Decisão**: ESLint 10 (flat config) + `typescript-eslint` (`recommendedTypeChecked`) + `eslint-config-prettier`, e Prettier 3 para formatação.
- **Motivo**: o lint pega bugs (promises sem `await`, `any` implícito); o Prettier cuida do estilo. O `eslint-config-prettier` desliga as regras de estilo do ESLint que brigariam com o Prettier.
- **Alternativas**: Biome (uma ferramenta só, mas fora do que a vaga e o mercado usam mais).

## R11. Testes

- **Decisão**: Vitest 5 + Supertest + nock (gateway, na Fase 2). Nesta fase: testes unitários da config, do `errorHandler` e do `/health` (ok e banco fora do ar), sem precisar de banco.
- **Motivo**: o Vitest roda TypeScript/ESM direto, sem configuração extra.

## R12. Docker

- **Decisão**: Dockerfile multi-stage em `node:24-alpine`: `deps` (npm ci) → `build` (prisma generate + tsc) → `runtime` (só `dist/`, dependências de produção e os arquivos do Prisma, rodando como usuário `node`). O Compose sobe `db` (postgres:16-alpine, com healthcheck) e `app` (depende do db saudável). Ao subir, o `app` executa `prisma migrate deploy`, o seed (idempotente) e depois o servidor.
- **Motivo**: FR-021 / SC-007, um comando só (`docker compose up`). O multi-stage deixa a imagem final sem compilador nem devDependencies.
- **Detalhe**: o seed roda com `tsx` na imagem final? Não. O seed é compilado junto (`dist/prisma/seed.js`) e roda com `node`. Assim o `tsx` não precisa ir para a imagem.

## R13. CI

- **Decisão**: GitHub Actions com Node 24, `npm ci`, `prisma generate`, `lint`, `format:check`, `typecheck` e `test`. O serviço Postgres entra na Fase 2, quando surgirem os testes de integração.
- **Motivo**: a constituição pede CI verde antes do merge.

## R14. Dependências desta fase

| Pacote                                                                 | Tipo | Por quê                                | Alternativa sem ele                          |
| ---------------------------------------------------------------------- | ---- | -------------------------------------- | -------------------------------------------- |
| express                                                                | prod | framework web (requisito)              | `node:http` puro, muito mais código          |
| helmet                                                                 | prod | cabeçalhos de segurança                | definir cada cabeçalho à mão                 |
| zod                                                                    | prod | validação de env, body, params e query | validação manual                             |
| pino, pino-http                                                        | prod | logs estruturados com redação          | `console.log`                                |
| @prisma/client, @prisma/adapter-pg                                     | prod | acesso ao banco tipado                 | SQL manual com `pg`                          |
| prisma                                                                 | dev* | CLI de migrations e generate           | migrations à mão                             |
| typescript, tsx, @types/*                                              | dev  | TypeScript                             | JavaScript puro                              |
| vitest, supertest, @types/supertest                                    | dev  | testes                                 | `node:test` (sem Supertest fica mais manual) |
| eslint, @eslint/js, typescript-eslint, eslint-config-prettier, globals | dev  | qualidade                              | revisão manual                               |
| prettier                                                               | dev  | formatação                             | formatação manual                            |
| pino-pretty                                                            | dev  | log legível no terminal                | ler JSON cru                                 |

\* A CLI do `prisma` é necessária na imagem final para `migrate deploy`. Por isso ela vai em `dependencies`, não em `devDependencies` (registrado em DECISIONS.md).
