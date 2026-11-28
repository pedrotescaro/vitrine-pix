# Plano da feature 002 · Contas e histórico de compras

**Branch** `002-contas-historico`
**Data** 27/11/2026
**Especificação** [spec.md](spec.md)

## Abordagem

Usar a mesma aplicação Express para autenticar a API e as páginas EJS. A conta viaja entre requisições como uma sessão guardada no PostgreSQL. Os serviços recebem o identificador autenticado do servidor, e o repositório limita as consultas a esse usuário. Assim, a vitrine continua pública, mas a compra, o histórico e a página de Pix passam a exigir conta.

## Contexto técnico

| Área        | Projeto e mudança planejada                                                                                                             |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Aplicação   | Node.js 24, TypeScript estrito, ESM, Express 5, EJS e JavaScript existente para formulários e status.                                   |
| Dados       | PostgreSQL 16, migração Prisma aditiva para `User`, `Session` e relacionamento `Payment.userId`.                                        |
| Sessão      | `express-session` com `connect-pg-simple` e `SESSION_SECRET` já previsto. Store injetável em `createApp`; produção usa PostgreSQL.      |
| Segurança   | Zod, bcrypt, `csrf-csrf`, `cookie-parser`, `express-rate-limit` e a redação de dados sensíveis no pino.                                 |
| Testes      | Vitest e Supertest, PostgreSQL isolado e nock para chamadas ao gateway. Teste dos fluxos no navegador em 1280 px e 375 px.              |
| Dependência | Checkout 001 consolidado no merge do PR #2. [Fase 2 da 001](../../docs/prompts/fase-2.md) é referência histórica para o checkout atual. |

## Verificação da constituição

| Princípio | Aplicação na feature                                                                                          |
| --------- | ------------------------------------------------------------------------------------------------------------- |
| I         | Preservar gravação inicial e eventos no PostgreSQL, usando a máquina de estados atual.                        |
| II        | Manter `Product.priceCents` como fonte do preço. Histórico apresenta o valor gravado na compra.               |
| III       | Reutilizar `PaymentGateway` e o adapter existente.                                                            |
| IV        | Sessão segura, bcrypt, validação com Zod, CSRF nas páginas, limites e filtro por dono na consulta.            |
| V         | Escrever e rodar testes que falham antes de implementar regras novas. Manter o gateway simulado na automação. |
| VI        | Reusar EJS, PostgreSQL e a arquitetura atual, acrescentando apenas a autenticação e as consultas necessárias. |
| VII       | Registrar decisões, uso de IA e evidências por etapa para revisão do Pedro.                                   |

O desenho atende à constituição em planejamento. A comprovação no código fica nas tarefas de implementação.

## Arquivos previstos

```text
specs/002-contas-historico/
├── spec.md, plan.md, tasks.md
├── research.md, data-model.md, quickstart.md
├── checklists/requirements.md
└── contracts/{http-api,pages}.md

prisma/{schema.prisma,migrations/}
src/app.ts e src/server.ts
src/modules/auth/          # cadastro, credenciais, sessão e interface HTTP
src/modules/payments/      # criação, consulta por dono, histórico e eventos
src/modules/pages/         # formulários, navegação e páginas com os services existentes
src/middlewares/           # autenticação, CSRF, tipo de conteúdo e limites
src/views/{pages,partials}/ e src/public/{css,js}/
tests/{unit,integration}/
```

## Sequência de implementação

1. **Preparação.** Conferir versões publicadas das dependências e testar o candidato bcrypt no Node 24 Alpine. Revisar a base da 001 e o ambiente isolado de testes com segredos fictícios.
2. **Fundação.** Testar e criar migração e infraestrutura de sessão. Validar o esquema do store real e a migração de uma base que já tem pagamentos sem dono.
3. **US1.** Testar autenticação, proteção CSRF e limites. Implementar cadastro, login, logout, usuário atual, retorno interno e formulários. Publicar os dados de conta somente pelo DTO da API e pelo contexto das páginas.
4. **US2.** Testar compra autenticada, controle de acesso e regressões antes de mudar o serviço. Reaproveitar o checkout atual, com identidade passada pelo middleware e consultas filtradas pelo repositório.
5. **US3.** Testar paginação e eventos. Implementar histórico e linha do tempo com uma projeção de dados adequada a cada tela.
6. **Validação.** Executar qualidade, testes completos, migração do Compose, cenários de navegador e documentação. A validação real do gateway é opcional e manual, mediante credencial autorizada.

Cada fase de `tasks.md` termina com evidências, decisões e revisão do Pedro antes de iniciar a seguinte. O [quickstart](quickstart.md) lista os cenários e os [contratos](contracts/) definem as interfaces.

## Controle de complexidade

O store de sessão no PostgreSQL usa uma conexão com ciclo de vida no servidor e a mesma base da aplicação. A tabela é criada pelo Prisma. Os testes que verificam persistência precisam do store real. Para testes unitários, a injeção mantém a inicialização sem banco ou rede. Detalhes e alternativas estão em [research.md](research.md).
