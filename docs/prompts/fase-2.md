# Prompt: Fase 2, pagamentos no back-end

> Como usar: cole tudo abaixo da linha no Claude Code, na raiz do projeto, com a branch `001-checkout-pix` ativa. Antes, faça a Fase 0 (seção "Pré-requisito").

---

Vamos fazer a **Fase 2 (pagamentos no back-end)** do Vitrine Pix. A Fase 1 (base) já está pronta e no GitHub, na branch `001-checkout-pix`.

## Leia antes de qualquer coisa

1. `AGENTS.md` (regras do projeto) e `.specify/memory/constitution.md` (princípios, com prioridade sobre qualquer preferência sua).
2. `docs/SPEC.md`, principalmente as seções 5 (gateway), 8 (modelo de dados) e 9 (API).
3. Feature ativa em `specs/001-checkout-pix/`: `spec.md`, `plan.md`, `research.md`, `data-model.md`, `contracts/http-api.md` e `tasks.md`.
4. `docs/gateway/juntosefaz.md` e `docs/gateway/samples.md` (respostas reais do staging).
5. O código da Fase 1: `src/app.ts`, `src/server.ts`, `src/config/env.ts`, `src/errors/app-error.ts`, `src/middlewares/error-handler.ts` e `src/lib/prisma.ts`. Siga os mesmos padrões de estrutura, nomes e comentários.

## Pré-requisito (Fase 0)

Confira se `docs/gateway/samples.md` tem as respostas reais do staging (criação, consulta, approve e erro 401).

- **Se estiver vazio:** pare e me avise. Não escreva o adapter sem as respostas reais.
- **Se estiver preenchido, compare com o que já está documentado:**
  - O `id` muda entre duas criações? Se mudar, registre em `docs/DECISIONS.md`, mas mantenha `gatewayPaymentId` sem índice único (o staging não persiste nada).
  - O `reference` enviado volta na resposta?
  - O `pix_code` vem na criação?
  - O formato dos erros é `{ "error": "<código>" }`?
- Qualquer diferença em relação a `docs/gateway/juntosefaz.md`: atualize o documento, registre em `docs/DECISIONS.md` e me avise antes de seguir.

## Escopo

Tarefas de `specs/001-checkout-pix/tasks.md`:

- **Phase 3 (US1), só a parte de back-end:** T024 a T037.
- **T045:** campo `isFinal` em `GET /api/v1/payments/:id` (a página de status usa na Fase 3).
- **Phase 6 (US4):** T051 a T053 (teste de produtos, Postgres na CI, smoke test opcional).

**Fora do escopo:** páginas EJS, CSS, JS do navegador (T038 a T044, T046 a T050), contas de usuário (feature 002), webhook, refresh e simulador (feature 003).

## Como trabalhar

1. **Antes de escrever código**, mostre o plano da fase em poucos itens e espere meu ok.
2. **Ordem TDD:** primeiro escreva os testes (T024 a T028), rode e me mostre que falham. Depois implemente até passarem. Os testes de regra de pagamento nunca podem ser escritos depois.
3. Marque `[X]` no `tasks.md` só quando a tarefa estiver feita **e** testada.
4. **Dependências novas:** antes de instalar, diga qual, por quê e a alternativa sem ela. Previsto: só `nock` (dev). Fixe versões exatas (`--save-exact`), como no resto do projeto.
5. **Comentários:** todo arquivo novo começa com um comentário em português dizendo o que faz e por quê. Decisões não óbvias levam comentário curto na linha, igual à Fase 1. Eu preciso conseguir explicar cada linha na entrevista.
6. **Não commite sem eu pedir.** Quando eu pedir: commits pequenos por assunto, em português, Conventional Commits, **sem** `Co-Authored-By` e sem qualquer atribuição a IA na mensagem.

## O que construir (detalhes que não podem faltar)

### 1. Dinheiro: `src/lib/money.ts` (T024, T029)

- Converte centavos ↔ decimal **sem** erro de ponto flutuante. `decimalToCents` usa `Math.round(valor * 100)` e recusa `NaN`, infinito e negativo. `centsToDecimal(3990) === 39.9`.
- `formatBRL(3990) === "R$ 39,90"` com `Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })`. Cuidado: o `Intl` usa espaço não separável; o teste precisa considerar isso.
- Única regra: centavos (inteiro) em todo o sistema; decimal **só** dentro do adapter do gateway.

### 2. Máquina de estados: `src/modules/payments/status-machine.ts` (T025, T030)

- Transições exatamente como em `data-model.md`: PENDING → APPROVED, DECLINED, FAILED, CANCELLED, EXPIRED; APPROVED → REFUNDED. Todo o resto é inválido.
- Funções puras: `canTransition(from, to)`, `assertTransition(from, to)` (lança `AppError` 409 `invalid_status_transition` com `details: [{ from, to }]`) e `isFinal(status)`.
- O mesmo status (ex.: PENDING → PENDING) **não é transição**: quem chama ignora, sem erro e sem evento.
- O teste cobre a matriz inteira 7×7, com `it.each` (49 casos).
- Use o enum `PaymentStatus` gerado pelo Prisma (`src/generated/prisma`), sem duplicar os valores.

### 3. Gateway

**`src/gateways/payment-gateway.ts` (T031):** a interface `PaymentGateway`, que o service usa sem saber qual provedor está por trás.

```ts
interface PaymentGateway {
  readonly provider: string; // "juntosefaz"
  createPayment(input: CreateGatewayPaymentInput): Promise<GatewayPayment>;
  getPayment(gatewayPaymentId: string): Promise<GatewayPayment>;
  cancelPayment(gatewayPaymentId: string, reason?: string): Promise<GatewayPayment>;
  refundPayment(gatewayPaymentId: string, reason?: string): Promise<GatewayPayment>;
}
```

- `CreateGatewayPaymentInput`: `{ reference, amountCents, currency, method, customerName, customerEmail, description }`. O valor entra em **centavos**.
- `GatewayPayment`: `{ gatewayPaymentId, status: PaymentStatus, pixCode: string | null, raw }`. O status já sai traduzido para o nosso enum.
- `cancelPayment` e `refundPayment` entram na interface agora (o adapter implementa), mas só ganham rota na feature 003.

**`src/gateways/gateway.errors.ts` (T031):** `GatewayError extends AppError`, com um campo `kind`. Mapeamento:

| `kind`           | HTTP | code                   |
| ---------------- | ---- | ---------------------- |
| `unavailable`    | 502  | `gateway_unavailable`  |
| `invalid_amount` | 400  | `invalid_amount`       |
| `rate_limited`   | 503  | `gateway_rate_limited` |
| `timeout`        | 504  | `gateway_timeout`      |
| `bad_request`    | 500  | `internal_error`       |

Mensagens amigáveis em português. **Nunca** colocar token, URL com token ou corpo cru da resposta na mensagem.

**`src/gateways/juntosefaz.gateway.ts` (T026, T032):** o adapter, a única parte do sistema que conhece o formato da Juntos Se Faz.

- **Construtor:** recebe `{ baseUrl, token, timeoutMs, logger, fetch? }`. O `fetch` é injetável para teste. Retry e backoff configuráveis, com padrão de 2 tentativas extras (300 ms e 900 ms).
- **Token vazio:** lança `GatewayError` `unavailable` sem fazer requisição.
- **Requisição:** `fetch` nativo com `AbortController` e timeout de `JUNTOSEFAZ_TIMEOUT_MS` por tentativa. Cabeçalhos `Authorization: Bearer` e `Content-Type: application/json`.
- **Corpo da criação:** `{ amount: centsToDecimal(amountCents), currency, reference, method, name, email, description }`.
- **Retry só para 429 e 5xx** (inclui 500 e 503). 401, 404 e 422 não repetem. Timeout também não repete: evita cobrança duplicada se o gateway processou e só demorou para responder. Registre isso em `DECISIONS.md`.
- **Mapeamento de status HTTP:** 401/404/503 → `unavailable`; 422 → `invalid_amount`; 429 depois dos retries → `rate_limited`; 5xx depois dos retries → `unavailable`; timeout → `timeout`; 400/413 → `bad_request`.
- **Status do gateway** (texto) → nosso enum: `pending`, `approved`, `declined`, `failed`, `cancelled`, `expired` e `refunded`. Status desconhecido (`captured`, `confirmed`, `updated`) vira erro `bad_request` e é logado. Não invente equivalência.
- **Validação da resposta:** valide a resposta do gateway com Zod. Resposta fora do formato vira `bad_request`.
- **Logs:** cada chamada registra método, rota, status HTTP, tentativa e duração. Nunca o token nem o e-mail (o logger já redige `authorization` e `customerEmail`; confirme).
- **Testes com nock:** desligue a rede real (`nock.disableNetConnect()`). O teste confirma o corpo enviado (valor decimal, `reference` = id do nosso pagamento), cada mapeamento de erro, o número de tentativas no retry e que o token não aparece na mensagem de erro. Use timeouts e backoff pequenos no teste para ele não demorar.

### 4. Produtos: `src/modules/products/` (T033, T051)

- `product.repository.ts` (único arquivo que fala com o Prisma), `product.service.ts`, `product.schemas.ts`, `product.controller.ts` e `product.routes.ts`.
- `GET /api/v1/products`: só ativos, ordenados por título, no formato `{ data: [...] }` de `contracts/http-api.md`. Não expor `active` nem `createdAt`.
- Uma função `findActiveBySlug(slug)` para a Fase 3 usar.

### 5. Pagamentos: `src/modules/payments/` (T027, T028, T034 a T037, T045)

**`payment.schemas.ts`:** Zod com `productId` (uuid), `customerName` (trim, de 2 a 100 caracteres) e `customerEmail` (trim, minúsculas, e-mail, até 254). O schema **não** tem campo de valor. Qualquer `amount` ou `amountCents` enviado pelo cliente é descartado (Zod remove chaves desconhecidas por padrão; o teste comprova). O id da rota também é validado como uuid.

**`payment.repository.ts`:**

- `createWithInitialEvent(data)` cria o `Payment` PENDING e o `PaymentEvent` (fromStatus null → PENDING, source API) numa transação.
- `transition(id, from, to, source, payload, extra?)` atualiza status e campos extras (`gatewayPaymentId`, `pixCode`, `failureReason`) e grava o `PaymentEvent` **na mesma transação**. Use `updateMany` com `where: { id, status: from }` para não sobrescrever uma mudança concorrente: se nenhuma linha mudar, lance 409.
- `findByIdWithProduct(id)`.
- O `payload` do evento nunca leva token, cabeçalhos nem e-mail. No máximo `gatewayPaymentId`, o status do gateway e o código de erro.

**`payment.service.ts`:** recebe `{ paymentRepository, productRepository, gateway, logger }` por injeção. Fluxo do `createPayment`:

1. Busca o produto ativo. Se não existir: 404 `product_not_found`, sem criar nada.
2. Copia `product.priceCents` para `amountCents`. **Nunca** usa valor do cliente.
3. Grava PENDING com evento inicial, **antes** de chamar o gateway.
4. Chama `gateway.createPayment` com `reference = payment.id`.
5. **Sucesso:** salva `gatewayPaymentId` e `pixCode`. Se o gateway já devolveu status final (approved, declined ou failed), aplica a transição pela máquina de estados com source `API`.
6. **`GatewayError`:** transiciona PENDING → FAILED com `failureReason = error.code` e relança o erro com `details: [{ paymentId }]`, para o cliente poder consultar o pagamento que falhou.
7. Erro inesperado: mesma coisa (FAILED com `failureReason: "internal_error"`) e relança.

`getPayment(id)` retorna o DTO de `contracts/http-api.md`, **sem** `customerEmail` e com `isFinal` (T045). Pagamento inexistente: 404 `payment_not_found`.

**`payment.controller.ts` e `payment.routes.ts`:** o controller só traduz HTTP (valida com Zod, chama o service, responde). `POST /api/v1/payments` → 201. `GET /api/v1/payments/:id` → 200.

### 6. Ligar tudo

- `src/app.ts`: `AppDependencies` ganha `prisma` e `gateway` (`PaymentGateway`). Monte um router `/api/v1` com produtos e pagamentos. Mantenha `checkDatabase` como está.
- `src/server.ts`: cria o `JuntosSeFazGateway` com as variáveis do `env.ts` e injeta no app.
- Atualize o teste de `/health` se a assinatura do `createApp` mudar.

### 7. Testes de integração (T028, T045, T051)

- **Banco de teste:** use `DATABASE_URL_TEST` (o banco `vitrine_test` já existe no Docker).
- **Setup global** em `tests/integration/setup.ts`: roda `prisma migrate deploy` no banco de teste uma vez e limpa as tabelas (`TRUNCATE ... CASCADE`) antes de cada teste.
- **Gateway:** o adapter real com nock. Assim o teste cobre o caminho completo HTTP → service → adapter.
- **Separação:** os testes unitários continuam rodando sem banco. Separe em dois projetos do Vitest (`unit` e `integration`) e crie os scripts `test:unit` e `test:integration`. `npm test` roda os dois.
- **Cenários obrigatórios de `payments.create.test.ts`:**
  1. Criação com sucesso: 201, `pixCode` salvo, `PaymentEvent` de criação gravado.
  2. Body com `amountCents: 1`: o pagamento sai com o preço do produto.
  3. Gateway responde 401: resposta 502, pagamento `FAILED` com `failureReason`, evento PENDING → FAILED.
  4. Gateway em timeout: resposta 504 e pagamento `FAILED`.
  5. Produto inativo: 404 e nenhum pagamento criado.
  6. E-mail inválido: 400 `validation_error` com `details`.
  7. Gateway devolve `approved` na criação: pagamento `APPROVED`, com dois eventos (criação e aprovação).
- **`payments.get.test.ts`:** formato do DTO, `isFinal`, sem `customerEmail`, 404 e 400 para id que não é uuid.
- **`products.test.ts`:** só ativos, ordenados por título.

### 8. CI e smoke test (T052, T053)

- Em `.github/workflows/ci.yml`, adicione o serviço `postgres:16-alpine` com healthcheck. Defina `DATABASE_URL_TEST` e rode `npm test` (unitário + integração).
- `tests/integration/gateway.smoke.test.ts`: chama o staging real **só** se `JUNTOSEFAZ_TOKEN` existir; caso contrário `describe.skip`. Fora da CI. Nunca imprime o token.

## Critérios de aceite (o que eu vou conferir)

- [ ] `npm run lint`, `npm run format:check`, `npm run typecheck` e `npm test` passam sem erro nem warning.
- [ ] Os testes de regra de pagamento foram vistos falhando antes da implementação (me mostre a saída).
- [ ] Nenhum `any` explícito no código de `src/`. Nenhum `console.log`.
- [ ] O token não aparece em log, erro, resposta, teste ou commit (procure no diff).
- [ ] `curl localhost:3000/api/v1/products` devolve os 4 produtos.
- [ ] `POST /api/v1/payments` com o token real no `.env` cria o pagamento no staging e devolve `pixCode`. Com o token vazio, devolve 502 e o pagamento fica `FAILED`.
- [ ] `docker compose up --build` continua saudável.
- [ ] Cenários 5, 6 e 7 do `specs/001-checkout-pix/quickstart.md` funcionando.
- [ ] `docs/gateway/juntosefaz.md` atualizado se a Fase 0 mostrou diferenças.

## Documentação ao final

- **`specs/001-checkout-pix/tasks.md`:** tarefas feitas marcadas com `[X]`.
- **`docs/DECISIONS.md`:** timeout sem retry, mapeamento de status do gateway e qualquer suposição sobre o formato de resposta.
- **`docs/AI_USAGE.md`:** uma linha nova com ferramenta, etapa, o que foi gerado, finalidade e como foi revisado e testado.
- **`README.md`:** marque as funcionalidades entregues, acrescente a Fase 2 na tabela "Andamento", complete a seção "Como funciona a integração" se algo mudou e descreva a API (rotas e exemplos de `curl`).
- **`AGENTS.md`:** tabela de comandos atualizada (`test:unit`, `test:integration`).

## Ao terminar

Pare e me mostre:

1. o que mudou (arquivos e o papel de cada um);
2. como testar, com os comandos `curl` prontos;
3. as decisões tomadas e por quê, em linguagem simples;
4. o que ficou pendente ou não verificado.

Depois espere o meu ok antes de commitar ou começar a Fase 3.
