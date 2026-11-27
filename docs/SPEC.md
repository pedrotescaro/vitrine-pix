# SPEC: Vitrine Pix (desafio técnico Full Stack Júnior, Juntos Se Faz)

> Versão 2 (27/11/2026). Revisada contra o enunciado oficial (github.com/juntossefaz/testevagajunior), a página da vaga (juntosefaz.com.br/vagajunior) e a documentação do gateway (juntosefaz.com.br/gateway/docs). O que mudou em relação à v1 está em "Correções da v2", no fim.

## 1. Contexto

Pedro, estudante de ADS na Fatec. Já usou Node.js, TypeScript, Next.js, Prisma, PostgreSQL, Docker Compose e GitHub Actions (projeto Stacklyst) e fez estágio mobile com Flutter. Ainda não usou Express nem AWS em projeto real e quer aprender os dois aqui. Vai precisar explicar cada linha na entrevista técnica.

A vaga é Full Stack Júnior Node.js, 100% remota, numa plataforma de venda de produtos digitais (pagamentos, usuários, afiliados, painel admin). Stack da vaga: Node.js, Express, EJS, HTML/CSS, PostgreSQL, Docker Compose, AWS. Diferenciais: TypeScript, AWS (EC2, S3, RDS), Firebase, Linux, CI/CD com GitHub Actions, integrações de pagamento e webhooks, testes unitários e de integração, SOLID, Clean Code e design patterns.

## 2. O que o desafio exige (fonte oficial)

Prazo: 3 dias úteis a partir do e-mail de 27/11/2026 (sexta). Meta: terça, 01/12/2026. Entrega: links em resposta ao e-mail. Repositório novo e público, **sem fork**.

**Obrigatório**

- Aplicação full stack com pagamento integrado a pelo menos um gateway (Juntos Se Faz ou Pagsmile), em sandbox/staging, sem dinheiro real.
- Front: interface funcional e responsiva, formulário que inicia a transação, exibição do status, tratamento de erro com feedback visual.
- Back: API, criação e consulta de pagamentos, persistência em banco, validação de entrada, tratamento de erros e exceções, credenciais guardadas de forma segura (`.env` fora do git e `.env.example` no repo).
- README com: nome e descrição, objetivo, tecnologias, execução local, variáveis de ambiente, gateway escolhido, explicação da integração, funcionalidades, **uso de IA explicado no próprio README** (ferramentas, etapas, trechos feitos com IA, finalidade, como foi revisado e testado) e link da aplicação hospedada, se houver.

**Diferenciais:** autenticação, histórico de transações, os dois gateways, webhooks, testes automatizados, Docker e Docker Compose, deploy, boas práticas de segurança e documentação da API.

**Pesos da avaliação** (usar para priorizar quando faltar tempo):

| Critério                          | Peso |
| --------------------------------- | ---- |
| Funcionalidade                    | 25%  |
| Integração com o gateway          | 25%  |
| Organização e qualidade do código | 20%  |
| Segurança e validação             | 10%  |
| Criatividade e UX                 | 10%  |
| Documentação                      | 10%  |

O enunciado diz que uma aplicação simples, funcional e bem estruturada vale mais que uma grande e incompleta. Metade da nota está em "funciona" e "integra com o gateway". Isso vem primeiro.

## 3. Regras de trabalho para o agente

1. Siga as fases da seção 12. Ao fim de cada fase, pare e mostre o que mudou, como testar e quais decisões tomou. Espere o ok do Pedro.
2. Antes de escrever código de uma fase, mostre o plano dela em poucos itens.
3. Explique decisões não óbvias em linguagem simples.
4. Nunca coloque token ou segredo em código, log ou commit. Nunca leia nem imprima o `.env`.
5. Commits pequenos em português, Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`). Commit só quando o Pedro pedir.
6. Atualize `docs/AI_USAGE.md` a cada fase.
7. Não invente comportamento do gateway. Se faltar informação, registre a suposição em `docs/DECISIONS.md` e avise.
8. Não adicione dependência sem dizer qual, por quê e qual seria a alternativa sem ela.

## 4. Produto

**Vitrine Pix:** loja de produtos digitais (e-books, cursos curtos, templates). O usuário cria conta, escolhe um produto, paga via Pix no staging e acompanha o status. Tem histórico de compras com linha do tempo.

Fluxo principal:

1. Usuário se cadastra e entra.
2. Vê os produtos e abre um.
3. Clica em comprar, confirma nome e e-mail e envia.
4. O back valida, grava o pagamento como `PENDING`, chama o gateway e salva `gatewayPaymentId` e `pixCode`.
5. A página de status mostra o código Pix (com botão copiar), o status e se atualiza a cada 5 s.
6. O status muda pelo simulador de avaliação, por webhook (assinado) ou por "atualizar status".
7. "Minhas compras" lista tudo, com a linha do tempo de eventos de cada pagamento.

## 5. Gateway: Juntos Se Faz (staging)

Escolha: documentação pública, token self-service e é o gateway da própria empresa. Pagsmile fica como próximo passo atrás da interface `PaymentGateway`. Antes de escrever no README que a Pagsmile exige contato comercial e KYC, confirme isso no site dela e anote a fonte.

Referência completa em `docs/gateway/juntosefaz.md`. O que muda o design:

| Fato do staging                                                                                              | Consequência no nosso código                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Não persiste nada. `GET /payments/:id` devolve o id pedido com dados demonstrativos (`status: "pending"`)    | Nosso banco é a fonte da verdade. "Atualizar status" é reconciliação defensiva: só aplica se o status do gateway for diferente e a transição for válida. No staging ela quase sempre não muda nada, e o README explica isso |
| Ações (`approve`, `decline`, `cancel`, `refund`, `expire`...) funcionam em qualquer estado e com qualquer id | A máquina de estados é nossa e roda **antes** de chamar a ação                                                                                                                                                              |
| Os exemplos mostram o mesmo sufixo de id em todas as criações                                                | **Não** pôr índice único em `gatewayPaymentId`. A chave de busca é o nosso `reference` (UUID do Payment). Confirmar na Fase 0                                                                                               |
| `/webhooks` é um CRUD simulado. Não há payload, assinatura nem entrega de eventos documentados               | O gateway nunca vai chamar nossa URL. O webhook é um contrato nosso, documentado como suposição e demonstrado com `npm run webhook:send`                                                                                    |
| Valor em decimal (`39.9`)                                                                                    | Banco e domínio em centavos (int). Conversão só no adapter                                                                                                                                                                  |
| Sem idempotência documentada                                                                                 | `reference` = UUID do nosso Payment, gerado antes da chamada                                                                                                                                                                |
| `status` no corpo da criação força `approved`, `declined` ou `failed`                                        | Útil para testar cenários à mão e no smoke test                                                                                                                                                                             |
| 120 req/min por IP; erros `{ "error": "<código>" }`                                                          | Retry com backoff só para 429 e 5xx; mapeamento de erros na seção 9                                                                                                                                                         |

## 6. Stack

| Camada      | Escolha                                                                 | Por quê                                               |
| ----------- | ----------------------------------------------------------------------- | ----------------------------------------------------- |
| Runtime     | Node.js 24 LTS + TypeScript strict                                      | Vaga + diferencial. A máquina do Pedro já tem Node 24 |
| Web         | Express 5                                                               | Requisito da vaga                                     |
| Views       | EJS + CSS próprio (ou Pico.css) + JS vanilla mínimo                     | EJS é requisito; SSR deixa o front rápido de fazer    |
| Banco       | PostgreSQL 16                                                           | Requisito                                             |
| ORM         | Prisma                                                                  | Já usado no Stacklyst; migrations versionadas         |
| Validação   | Zod                                                                     | Mesmo schema valida body, query, params e env         |
| Auth        | express-session + connect-pg-simple + bcrypt                            | Sessão em cookie httpOnly, simples para SSR           |
| Segurança   | helmet, express-rate-limit, csrf-csrf, cookie `secure`/`sameSite`       | Diferencial pedido                                    |
| HTTP        | fetch nativo com AbortController (timeout) e retry com backoff          | Sem dependência extra                                 |
| Logs        | pino + pino-http com redact de `authorization`, `cookie` e segredos     | Logs estruturados sem vazar token                     |
| Testes      | Vitest + Supertest + nock                                               | Unitário e integração, gateway mockado                |
| Docs da API | OpenAPI 3 + swagger-ui-express em `/docs`                               | Diferencial                                           |
| Infra       | Dockerfile multi-stage + Docker Compose (app + db)                      | Diferencial; avaliador sobe com um comando            |
| CI          | GitHub Actions: lint, typecheck, testes com Postgres de serviço         | Diferencial                                           |
| Deploy      | Render ou Railway primeiro. AWS EC2 + Docker Compose só se sobrar tempo | Link hospedado é pedido; AWS é desejável na vaga      |
| Qualidade   | ESLint + Prettier                                                       |                                                       |

Fora do escopo: Firebase (aparece na vaga, mas não ajuda neste desafio), SPA, filas, cache, microsserviços.

## 7. Arquitetura

```
src/
  config/env.ts            # Zod valida process.env no boot; falha cedo
  app.ts / server.ts
  modules/
    auth/                  # routes, controller, service, schemas
    products/
    payments/
      payment.routes.ts
      payment.controller.ts
      payment.service.ts   # regras de negócio + máquina de estados
      payment.repository.ts
      payment.schemas.ts
      status-machine.ts
    webhooks/
  gateways/
    payment-gateway.ts     # interface PaymentGateway
    juntosefaz.gateway.ts  # adapter
    gateway.errors.ts      # erros do provedor -> erros de domínio
  middlewares/             # errorHandler, requireAuth, rateLimit, csrf
  views/                   # EJS: layout, partials, pages
  public/                  # css, js
prisma/schema.prisma, prisma/seed.ts
tests/unit, tests/integration
docs/ (SPEC, DECISIONS, AI_USAGE, gateway/, openapi.yaml)
```

`PaymentGateway` tem `createPayment`, `getPayment`, `cancelPayment`, `refundPayment` e `simulate(action)`. O service depende só da interface, o que permite plugar a Pagsmile sem mexer nele (Adapter + inversão de dependência, o "D" do SOLID).

## 8. Modelo de dados

- **User:** id (uuid), name, email (único, minúsculo), passwordHash, createdAt.
- **Product:** id, slug (único), title, description, priceCents (int), active, createdAt. Seed com 3 ou 4 produtos.
- **Payment:** id (uuid, também é o `reference` no gateway), userId, productId, customerName, customerEmail, amountCents (int, copiado do produto), currency (`BRL`), method (`pix`), status (enum), gatewayProvider, gatewayPaymentId (**sem unique**), pixCode, failureReason, createdAt, updatedAt. Índices em userId e gatewayPaymentId.
- **PaymentEvent:** id, paymentId, fromStatus, toStatus, source (`api`, `webhook`, `poll`, `manual`, `simulator`), payload (jsonb, sem dados sensíveis), createdAt.
- **WebhookDelivery:** id, eventId (único), paymentId (nullable), signatureValid, status (`processed`, `ignored_duplicate`, `ignored_invalid_transition`, `rejected`), receivedAt, processedAt.

Status: `PENDING`, `APPROVED`, `DECLINED`, `FAILED`, `CANCELLED`, `EXPIRED`, `REFUNDED`.

Transições permitidas (o resto responde 409):

- PENDING → APPROVED, DECLINED, FAILED, CANCELLED, EXPIRED
- APPROVED → REFUNDED
- Finais: DECLINED, FAILED, CANCELLED, EXPIRED, REFUNDED

## 9. API (`/api/v1`)

| Método | Rota                       | Auth                           | Descrição                                       |
| ------ | -------------------------- | ------------------------------ | ----------------------------------------------- |
| POST   | /auth/register             | não                            | cria conta                                      |
| POST   | /auth/login                | não                            | inicia sessão                                   |
| POST   | /auth/logout               | sim                            | encerra sessão                                  |
| GET    | /products                  | não                            | lista produtos ativos                           |
| POST   | /payments                  | sim                            | cria pagamento para `productId`                 |
| GET    | /payments                  | sim                            | histórico do usuário, paginado de 10 em 10      |
| GET    | /payments/:id              | sim                            | detalhe + eventos (só do dono, senão 404)       |
| POST   | /payments/:id/refresh      | sim                            | consulta o gateway e reconcilia                 |
| POST   | /payments/:id/cancel       | sim                            | cancela se PENDING                              |
| POST   | /webhooks/juntosefaz       | assinatura                     | recebe notificação de status                    |
| POST   | /dev/payments/:id/simulate | só com `ENABLE_SIMULATOR=true` | approve, decline ou expire via ações do gateway |
| GET    | /health                    | não                            | checa app e banco                               |

Regras:

- O valor vem sempre do produto no banco, nunca do cliente.
- Erro em formato único: `{ "error": { "code": "...", "message": "...", "details": [...] } }`.
- Erros do gateway: 401/404/503 → 502 `gateway_unavailable` (log sem token); 422 → 400 `invalid_amount`; 429 e 5xx → até 2 retries com backoff, depois 503/502; timeout → 504 `gateway_timeout`; 400/413 → 500 (bug nosso).
- Se o gateway falhar depois do pagamento gravado: marcar FAILED com `failureReason`, mostrar mensagem amigável e permitir nova tentativa (gera outro pagamento).

**Simulador:** é a única forma de o avaliador ver o pagamento aprovado, porque o Pix do staging não é pagável. Por isso ele fica ligado por uma flag `ENABLE_SIMULATOR` (padrão `true` em dev e na demo hospedada, `false` em produção real), não só por `NODE_ENV`. Exige login e só atua sobre pagamentos do próprio usuário. Na página de status aparece como um painel "Modo demonstração".

### Webhook

A documentação não descreve assinatura nem payload. Suposição (em DECISIONS.md): HMAC SHA-256 do corpo bruto com `WEBHOOK_SECRET`, enviado em `x-signature`, comparado com `crypto.timingSafeEqual`; 401 se inválido. Corpo: `{ "eventId", "reference", "status" }`; busca o pagamento por `reference`. Idempotência por `eventId` (ou SHA-256 do corpo se faltar). Responde 200 rápido; transição inválida é registrada e responde 200. `npm run webhook:send -- <paymentId> approved` assina e envia um webhook local.

## 10. Front (EJS)

Páginas: home com produtos, detalhe/checkout, entrar e cadastrar, status do pagamento, minhas compras, erro.

- Mobile first, um breakpoint.
- Validação no HTML (`required`, `type=email`) e erros do servidor ao lado dos campos, sem perder o que foi digitado.
- Botão de envio desabilita e mostra "Processando..." para evitar clique duplo.
- Status com cor **e** texto.
- Polling a cada 5 s em `GET /api/v1/payments/:id`, parando em status final ou após 10 minutos.
- "Copiar código Pix" com feedback. QR code em imagem é opcional.
- Mensagens flash de sucesso e erro.

## 11. Variáveis de ambiente (`.env.example`)

```
NODE_ENV=development
PORT=3000
DATABASE_URL=postgresql://app:app@localhost:5432/vitrine
DATABASE_URL_TEST=postgresql://app:app@localhost:5432/vitrine_test
SESSION_SECRET=troque-por-uma-string-longa-aleatoria
JUNTOSEFAZ_BASE_URL=https://www.juntosefaz.com.br/gateway/api/v1
JUNTOSEFAZ_TOKEN=
JUNTOSEFAZ_TIMEOUT_MS=8000
WEBHOOK_SECRET=troque-por-uma-string-longa-aleatoria
ENABLE_SIMULATOR=true
```

## 12. Plano

**Fase 0 (Pedro, à mão, ~30 min):** criar conta em juntosefaz.com.br/gateway/conta, pegar o token de staging, rodar com curl `POST /payments` duas vezes, `GET /payments/:id`, `POST /payments/:id/approve` e uma chamada com token errado. Colar as respostas (sem o token) em `docs/gateway/samples.md`. Responder: o `id` muda entre criações? O `reference` volta na resposta?

**Fase 1, base (sexta):** projeto TS, ESLint, Prettier, Express, env com Zod, pino, error handler, `/health`, Dockerfile, docker-compose com Postgres, Prisma com schema e seed, CI com lint e typecheck.

**Fase 2, pagamentos no back (sábado ou segunda cedo):** adapter com timeout e retry, máquina de estados, service, rotas de pagamento, testes unitários e de integração.

**Fase 3, auth e front (segunda):** cadastro, login, sessão, CSRF, rate limit em login e criação de pagamento, páginas EJS, polling, simulador na página de status.

**Fase 4, eventos (segunda à noite):** webhook com assinatura e idempotência, refresh, cancelamento, linha do tempo.

**Fase 5, entrega (terça):** OpenAPI em `/docs`, README completo com a seção de IA, deploy, revisão de segurança (nenhum segredo no repo, `npm audit`), teste do zero com `docker compose up` seguindo só o README, envio dos links por e-mail.

**Se apertar o prazo, corte nesta ordem:** QR code em imagem → OpenAPI → AWS → webhook (mantendo simulador e refresh) → paginação. Nunca corte: criação e status do pagamento, validação, tratamento de erro, README e seção de IA.

## 13. Testes mínimos

- Unitários: máquina de estados (todas as transições), centavos ↔ decimal, schemas Zod, assinatura do webhook, mapeamento de erros do gateway.
- Integração (Supertest + Postgres de teste + nock): criar pagamento com sucesso; gateway 401; timeout; valor manipulado no body é ignorado; usuário A não vê pagamento de B; webhook válido muda status; webhook repetido não duplica evento; assinatura inválida dá 401; simulador desligado responde 404.
- Smoke opcional contra o staging real, pulado sem `JUNTOSEFAZ_TOKEN`.

## 14. README (checklist do enunciado)

- [ ] Nome e descrição
- [ ] Objetivo
- [ ] Tecnologias
- [ ] Como rodar (com e sem Docker)
- [ ] Variáveis de ambiente
- [ ] Gateway escolhido e por quê
- [ ] Integração: fluxo, conversão de valor, reconciliação, webhook (suposição), limitações do staging, simulador
- [ ] Funcionalidades, com prints ou GIF
- [ ] **Uso de IA completo no README** (ferramentas, etapas, trechos, finalidade, revisão e testes); `docs/AI_USAGE.md` como registro detalhado
- [ ] Link da aplicação hospedada
- [ ] Decisões e próximos passos (Pagsmile, AWS, afiliados)

## Correções da v2

1. O enunciado exige a explicação de IA **dentro do README**, não só um link.
2. `GET /payments/:id` do staging devolve dados demonstrativos, então "atualizar status" quase nunca muda nada. Fica como reconciliação defensiva e é explicado no README.
3. Os ids de exemplo do gateway repetem. `gatewayPaymentId` não pode ser único; o webhook busca por `reference`.
4. O `/webhooks` do gateway é só um CRUD simulado e nunca entrega eventos. O webhook é contrato nosso.
5. O simulador é o que mostra o fluxo completo para o avaliador. Passa a depender de `ENABLE_SIMULATOR` em vez de só `NODE_ENV=development`, para funcionar também na demo hospedada.
6. Node 24 LTS (o que está instalado) em vez de 22.
7. Pesos da avaliação e ordem de corte adicionados.
