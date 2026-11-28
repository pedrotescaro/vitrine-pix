# Relatório de validação do gateway Juntos Se Faz

Validação técnica do gateway usado pelo Vitrine Pix, com **requisições reais** ao staging oficial, além dos testes automatizados com mock. Os resultados entre os marcadores `RESULTADOS` são gerados por `npm run gateway:smoke` (`scripts/gateway-smoke.ts`); o restante é análise escrita.

## Como reproduzir

```bash
# precisa de JUNTOSEFAZ_TOKEN no .env (nunca versionado)
npm run gateway:smoke      # ~40 requisições reais; sai com código 1 se um teste obrigatório falhar
npm run test:smoke         # 2 testes do adapter real contra o staging (Vitest)
npm test                   # unitários + integração, tudo com mock, sem token
```

## Resumo

- **O gateway está operacional.** Os 33 testes reais passaram, incluindo todos os obrigatórios: conectividade, autenticação, criação de pagamento, as 8 ações de simulação, `/pix`, `/webhooks` e os erros documentados (400, 401, 404, 413 e 422).
- **É um ambiente de simulação, não um processador.** Não persiste nada, não valida transições, não tem idempotência e não entrega webhooks. O código Pix não é pagável.
- **A arquitetura do Vitrine Pix já trata cada uma dessas limitações** (tabela "Responsabilidades do back-end"). Nenhuma descoberta exigiu mudar o design: elas confirmam com evidência o que estava em `docs/DECISIONS.md`.
- **As Fases 1, 2 e 3 já foram implementadas** sobre esse entendimento. A integração (`JuntosSeFazGateway`) criou pagamentos reais no staging pelo app, pela API e pelo navegador.

## Testes que não dá para fazer de forma segura no staging (cobertos com mock)

Não é seguro nem educado provocar timeout, queda de conexão, 429, 500 ou 503 num serviço de terceiros. Esses cenários estão nos testes automatizados com **nock** (o `fetch` do adapter é interceptado) e com um `fetch` falso injetado. **Mock não conta como teste real do gateway**: o que ele prova é que o NOSSO adapter reage corretamente.

| Cenário                                        | Onde                                                                                          | Comportamento verificado                                                             |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Timeout                                        | `tests/unit/gateways/juntosefaz.gateway.test.ts`, `tests/integration/payments.create.test.ts` | 504 `gateway_timeout`, **uma única tentativa** (não repete), pagamento fica `FAILED` |
| Falha de conexão                               | `tests/unit/gateways/juntosefaz.gateway.test.ts`                                              | 502 `gateway_unavailable`, sem retry                                                 |
| 429 rate limit                                 | `tests/unit/gateways/juntosefaz.gateway.test.ts`                                              | 3 tentativas com backoff, depois 503 `gateway_rate_limited`                          |
| 500 / 503 indisponível                         | `tests/unit/gateways/juntosefaz.gateway.test.ts`                                              | retry com backoff; recuperação na 3ª tentativa; senão 502                            |
| 401 / 404 / 422 / 400 / 413                    | `tests/unit/gateways/juntosefaz.gateway.test.ts`                                              | mapeamento para erro nosso, sem retry                                                |
| Status desconhecido / resposta fora do formato | `tests/unit/gateways/juntosefaz.gateway.test.ts`                                              | erro `bad_request`, nada de equivalência inventada                                   |

**Sobre o mock do `fetch` nativo:** o nock 15 intercepta o `fetch` do Node 24 (testado), com duas limitações encontradas na prática: `.delay()` é ignorado e resposta montada por função trava a requisição. Por isso o timeout é testado com um `fetch` falso injetado no adapter. A alternativa seria o `MockAgent` do Undici; não foi preciso.

## Divergências em relação à documentação

| Ponto               | Documentação                                        | Comportamento real                                                                                                                            |
| ------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Ids de pagamento    | exemplos mostram sempre `payments_0123456789abcdef` | id aleatório a cada criação (`payments_<16 hex>`)                                                                                             |
| `GET /payments/:id` | "retorna o id informado, sem consultar registros"   | confirmado: só `id`, `type`, `status: "pending"`, `environment`, `simulated` e um `created_at` novo; sem `amount`, `reference` nem `pix_code` |
| `amount` ausente    | "nenhum campo é obrigatório"                        | confirmado: cria o pagamento (201) **sem valor**. O adapter sempre envia `amount`, e o valor vem do banco                                     |
| `/health`           | "requer autenticação"                               | confirmado: sem token responde 401 (incomum para health check, mas documentado)                                                               |

Nenhuma divergência de status HTTP ou de código de erro foi encontrada.

## Responsabilidades do back-end do Vitrine Pix

| O gateway não faz         | O Vitrine Pix faz                                                                       | Onde                                          |
| ------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------- |
| persistir pagamentos      | grava cada pagamento e cada mudança de status no PostgreSQL                             | `payment.repository.ts`                       |
| validar transições        | máquina de estados; transição inválida → 409                                            | `status-machine.ts`                           |
| idempotência              | `reference` = UUID do nosso pagamento, gravado antes da chamada; timeout não é repetido | `payment.service.ts`, `juntosefaz.gateway.ts` |
| filtrar por `reference`   | guarda o `gatewayPaymentId` devolvido na criação                                        | `Payment.gatewayPaymentId`                    |
| entregar webhooks         | contrato interno HMAC SHA-256 + script local (feature 003)                              | planejado                                     |
| Pix pagável               | simulador protegido por `ENABLE_SIMULATOR` (feature 003)                                | planejado                                     |
| validar o valor da compra | preço sempre do banco, em centavos; conversão só no adapter                             | `payment.service.ts`, `money.ts`              |

## Arquitetura de integração

| Requisito                          | Situação                          | Evidência                                                                                                                                   |
| ---------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Criação de pagamento               | ✅ implementado                   | `PaymentGateway.createPayment`, testes unitários e de integração, smoke real                                                                |
| Consulta de status                 | ✅ implementado                   | `getPayment` (a rota de refresh entra na feature 003)                                                                                       |
| Cancelamento e reembolso           | ✅ no adapter                     | `cancelPayment`, `refundPayment` (rotas na feature 003)                                                                                     |
| Normalização de status             | ✅                                | `STATUS_MAP`; status desconhecido vira erro                                                                                                 |
| Timeout com AbortController        | ✅                                | `JuntosSeFazGateway.send`                                                                                                                   |
| Retry com backoff só quando seguro | ✅                                | só 429 e 5xx; timeout e falha de rede não repetem                                                                                           |
| Respostas inesperadas              | ✅                                | validação com Zod → `bad_request`                                                                                                           |
| Idempotência e cobrança duplicada  | ✅                                | reference = Payment.id; botão desabilitado; teste de clique triplo = 1 pagamento                                                            |
| Centavos → decimal                 | ✅                                | `money.ts` (testado com casos de ponto flutuante)                                                                                           |
| Logs sem dados sensíveis           | ✅                                | redact do pino; teste confirma que o token não aparece                                                                                      |
| Pagsmile no futuro                 | ✅ preparado, ❌ não implementado | basta um novo adapter de `PaymentGateway`. Não há credenciais, documentação nem testes da Pagsmile, então ela **não** é declarada funcional |

## Segurança e integridade financeira

| Garantia                                   | Situação         | Evidência                                                              |
| ------------------------------------------ | ---------------- | ---------------------------------------------------------------------- |
| Preço obtido no back-end                   | ✅ testado       | `payments.create.test.ts`, `pages.test.ts` (valor manipulado ignorado) |
| Front-end não manipula valores             | ✅ testado       | schema sem campo de valor; formulário só manda nome e e-mail           |
| Token nunca vai ao navegador               | ✅ verificado    | busca em arquivos, respostas e logs; token só no `.env`                |
| Usuário não vê pagamento de outro          | ⏳ não executado | depende de contas (feature 002)                                        |
| Aprovado não volta para pendente           | ✅ testado       | matriz 7×7 em `status-machine.test.ts`                                 |
| Eventos duplicados sem efeito duplicado    | ⏳ não executado | idempotência do webhook (feature 003)                                  |
| Webhook com HMAC SHA-256 do corpo bruto    | ⏳ não executado | feature 003; decisão interna, não recurso do gateway                   |
| Simulador protegido por `ENABLE_SIMULATOR` | ⏳ não executado | variável validada no `env.ts`; rota na feature 003                     |
| Banco como fonte da verdade                | ✅               | a investigação 3 comprova a necessidade; implementado                  |

## Estrutura de testes

O prompt de validação sugeria alguns nomes de arquivo. A estrutura existente foi mantida (regra do projeto: preservar a arquitetura), com esta correspondência:

| Sugerido                                    | Existente                                                           | Tipo                                                       |
| ------------------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------- |
| `scripts/test-gateway.mjs`                  | `scripts/gateway-smoke.ts` (`npm run gateway:smoke`)                | smoke real, manual                                         |
| `tests/unit/gateways/juntosefaz.test.ts`    | `tests/unit/gateways/juntosefaz.gateway.test.ts`                    | unitário + contrato (formato da resposta validado com Zod) |
| `tests/unit/payments/payment-state.test.ts` | `tests/unit/payments/status-machine.test.ts`                        | unitário                                                   |
| `tests/integration/payments.test.ts`        | `tests/integration/payments.create.test.ts`, `payments.get.test.ts` | integração (app + banco + gateway mockado)                 |
| `tests/integration/webhooks.test.ts`        | não existe ainda                                                    | **não executado**: webhook é a feature 003                 |
| testes end-to-end                           | não automatizados                                                   | fluxo completo conferido à mão no navegador (Fase 3)       |

## Riscos técnicos

1. **O comportamento do staging pode mudar sem aviso** (ambiente de testes de terceiros). Mitigação: `npm run gateway:smoke` detecta em segundos; o adapter valida as respostas com Zod.
2. **Limite de 120 req/min por IP do servidor**, compartilhado por todos os clientes. Mitigação: rate limit de 10 compras por minuto por IP no Vitrine Pix.
3. **Webhook sem contrato oficial.** O formato HMAC é suposição nossa; se o gateway publicar outro, só o verificador muda.
4. **Pagamento sem `amount` é aceito pelo gateway.** Mitigação: o adapter sempre envia o valor do banco e há teste do corpo enviado.

## Correções necessárias

Nenhuma correção de código foi necessária a partir desta validação. A divergência dos ids já estava registrada em `docs/gateway/juntosefaz.md` e `docs/DECISIONS.md`. Foi acrescentado um teste unitário para falha de conexão (sem retry).

## Recomendações

- Rodar `npm run gateway:smoke` antes de cada demonstração e antes da entrega.
- Feature 003: implementar o simulador (único jeito de mostrar aprovação), o webhook interno com HMAC e idempotência por `eventId`, e a rota de refresh como reconciliação defensiva.
- Feature 002: isolamento por usuário (404 para pagamento de outro usuário) e CSRF.

## Resultados das requisições reais

<!-- RESULTADOS:INICIO -->

_Gerado por `npm run gateway:smoke` em 2026-11-28T00:21:13.076Z. Não edite à mão: rode o comando de novo._

**Ambiente:** staging oficial (`https://www.juntosefaz.com.br/gateway/api/v1`), dados fictícios, token lido do ambiente e nunca impresso.

### Vitrine Pix · Gateway Diagnostics

| Gateway       | Ambiente                      |
| ------------- | ----------------------------- |
| Juntos Se Faz | Staging (operações simuladas) |

| Verificação            | Resultado                                               | Evidência                                                      |
| ---------------------- | ------------------------------------------------------- | -------------------------------------------------------------- |
| Conectividade da API   | ✅ Operacional                                          | /health e /balance responderam 200 (staging, simulated)        |
| Autenticação Bearer    | ✅ Operacional                                          | token válido aceito; ausente e inválido → 401 invalid_token    |
| Criação de pagamento   | ✅ Operacional                                          | 201 com todos os campos; status forçado funciona               |
| Geração de Pix         | ✅ Simulada                                             | pix_code SIMULATED_PIX_NOT_PAYABLE_ (não pagável)              |
| Aprovação de pagamento | ✅ Simulada                                             | approve → approved                                             |
| Cancelamento           | ✅ Simulado                                             | cancel → cancelled                                             |
| Reembolso              | ✅ Simulado                                             | refund → refunded                                              |
| Idempotência           | ⚠️ Ausente no gateway                                   | tratada no nosso banco (reference = Payment.id)                |
| Persistência de status | ⚠️ Não persiste                                         | banco do Vitrine Pix é a fonte da verdade                      |
| Tratamento de erros    | ✅ Conforme a doc                                       | 400, 401, 404, 413 e 422 reais; 429/500/503/timeout via mock   |
| Webhooks               | ⚠️ Não suportado                                        | sem entrega nem assinatura documentadas; contrato interno HMAC |
| **Diagnóstico geral**  | **✅ Operacional, com as limitações de staging abaixo** | 33 testes reais                                                |

### Totais (requisições reais)

| Executados | PASS | FAIL | BLOCKED | SKIPPED | Obrigatórios com falha |
| ---------- | ---- | ---- | ------- | ------- | ---------------------- |
| 33         | 33   | 0    | 0       | 0       | 0                      |

Tempo de resposta: mínimo 141 ms · mediana 153 ms · p95 283 ms · máximo 724 ms (inclui a latência da rede local).

### Resultados individuais

| #   | Grupo         | Teste                                                        | Esperado | Recebido | Tempo  | Resultado | Observações                                                             |
| --- | ------------- | ------------------------------------------------------------ | -------- | -------- | ------ | --------- | ----------------------------------------------------------------------- |
| C1  | Conectividade | **GET /health com token**                                    | 200      | 200      | 724 ms | PASS      | -                                                                       |
| C2  | Conectividade | **GET /balance com token (saldo simulado)**                  | 200      | 200      | 162 ms | PASS      | -                                                                       |
| A1  | Autenticação  | **GET /health sem token**                                    | 401      | 401      | 162 ms | PASS      | -                                                                       |
| A2  | Autenticação  | **GET /balance sem token**                                   | 401      | 401      | 159 ms | PASS      | -                                                                       |
| A3  | Autenticação  | **GET /balance com token inválido**                          | 401      | 401      | 201 ms | PASS      | -                                                                       |
| P1  | Pagamentos    | **POST /payments (pending, payload de referência)**          | 201      | 201      | 167 ms | PASS      | -                                                                       |
| P2  | Pagamentos    | **POST /payments com status "approved" (força o resultado)** | 201      | 201      | 145 ms | PASS      | -                                                                       |
| P3  | Pagamentos    | **POST /payments com status "declined" (força o resultado)** | 201      | 201      | 163 ms | PASS      | -                                                                       |
| P4  | Pagamentos    | **POST /payments com status "failed" (força o resultado)**   | 201      | 201      | 153 ms | PASS      | -                                                                       |
| P5  | Pagamentos    | POST /payments com status desconhecido "captured"            | 201      | 201      | 149 ms | PASS      | a doc diz que status fora de approved/declined/failed vira "pending"    |
| P6  | Pagamentos    | GET /payments (lista)                                        | 200      | 200      | 148 ms | PASS      | -                                                                       |
| P7  | Pagamentos    | **GET /payments/:id do pagamento criado**                    | 200      | 200      | 157 ms | PASS      | consulta não devolve pix_code, amount nem reference (só id e status)    |
| S1  | Ações         | **POST /payments/:id/approve**                               | 200      | 200      | 167 ms | PASS      | -                                                                       |
| S2  | Ações         | POST /payments/:id/decline                                   | 200      | 200      | 158 ms | PASS      | -                                                                       |
| S3  | Ações         | **POST /payments/:id/cancel**                                | 200      | 200      | 153 ms | PASS      | -                                                                       |
| S4  | Ações         | POST /payments/:id/expire                                    | 200      | 200      | 152 ms | PASS      | -                                                                       |
| S5  | Ações         | **POST /payments/:id/refund**                                | 200      | 200      | 147 ms | PASS      | -                                                                       |
| S6  | Ações         | POST /payments/:id/retry                                     | 200      | 200      | 143 ms | PASS      | -                                                                       |
| S7  | Ações         | POST /payments/:id/confirm                                   | 200      | 200      | 147 ms | PASS      | -                                                                       |
| S8  | Ações         | POST /payments/:id/capture                                   | 200      | 200      | 152 ms | PASS      | -                                                                       |
| X1  | Pix           | POST /pix                                                    | 201      | 201      | 167 ms | PASS      | -                                                                       |
| X2  | Pix           | GET /pix/:id                                                 | 200      | 200      | 145 ms | PASS      | -                                                                       |
| W1  | Webhooks      | GET /webhooks                                                | 200      | 200      | 146 ms | PASS      | lista demonstrativa; a doc não descreve payload, assinatura nem entrega |
| N1  | Erros         | **POST /payments sem token**                                 | 401      | 401      | 155 ms | PASS      | -                                                                       |
| N2  | Erros         | **POST /payments com token inválido**                        | 401      | 401      | 153 ms | PASS      | -                                                                       |
| N3  | Erros         | **amount negativo (-10)**                                    | 422      | 422      | 151 ms | PASS      | -                                                                       |
| N4  | Erros         | **amount zero**                                              | 422      | 422      | 148 ms | PASS      | -                                                                       |
| N5  | Erros         | amount como texto ("39.9")                                   | 422      | 422      | 141 ms | PASS      | -                                                                       |
| N6  | Erros         | amount ausente (a doc diz que nenhum campo é obrigatório)    | 201      | 201      | 146 ms | PASS      | -                                                                       |
| N7  | Erros         | **JSON malformado**                                          | 400      | 400      | 144 ms | PASS      | -                                                                       |
| N8  | Erros         | **endpoint inexistente**                                     | 404      | 404      | 203 ms | PASS      | -                                                                       |
| N9  | Erros         | campos desconhecidos são ignorados                           | 201      | 201      | 150 ms | PASS      | -                                                                       |
| N10 | Erros         | **corpo acima de 32 KB**                                     | 413      | 413      | 283 ms | PASS      | -                                                                       |

Em **negrito**: testes obrigatórios (falha deles faz o comando sair com código 1).

### Investigações do sandbox

| Pergunta                                                                                                | Resposta                                                                                                                                              | Evidência                                                                                                             | Impacto no Vitrine Pix                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 e 2. Mesma referência devolve o mesmo pagamento (idempotência)?                                       | Não: cada POST cria um id novo, mesmo com reference igual                                                                                             | reference a5c4ac9e-6dcd-471d-8c40-d383790d0931 → payments_fc657c672ad3e890 e payments_39d08ed3e4d95d26 (HTTP 201/201) | Sem idempotência no gateway: a proteção contra cobrança duplicada fica no nosso banco (Payment.id como reference) e o timeout não é repetido.                                |
| 3. Depois de aprovar, a consulta devolve o status aprovado (persistência)?                              | Não: a consulta devolve "pending"                                                                                                                     | approve → "approved"; GET logo depois → "pending"                                                                     | Um HTTP 200 da ação não significa estado salvo. O nosso banco é a fonte da verdade do status.                                                                                |
| 4. Um id inventado devolve 404?                                                                         | Não: HTTP 200 com dados demonstrativos                                                                                                                | GET /payments/payments_id_que_nunca_existiu → HTTP 200, status "pending"                                              | A consulta não prova que o pagamento existe. Reconciliação (refresh) só pode aplicar transições válidas e nunca apagar dados nossos.                                         |
| 5. A consulta por reference filtra resultados reais?                                                    | Não: devolve sempre o registro demonstrativo "payments_demo"                                                                                          | GET /payments?reference=65649a14-cb22-43fe-a53b-131b3eb99a63 (nunca criado) → 1 item(ns), id payments_demo            | Não dá para recuperar um pagamento pelo reference no gateway. O id do gateway fica salvo no nosso banco.                                                                     |
| 6. O gateway recusa transições contraditórias (aprovar, depois recusar, reembolsar, voltar a pendente)? | Não: todas são aceitas com HTTP 200                                                                                                                   | approve → 200 "approved"; decline → 200 "declined"; refund → 200 "refunded"; retry → 200 "pending"                    | A máquina de estados precisa ficar no nosso back-end (status-machine.ts), que rejeita essas transições com 409.                                                              |
| 7. Existe assinatura e entrega de webhooks documentada?                                                 | Não: /webhooks é um CRUD simulado; não há payload, cabeçalho de assinatura nem entrega de eventos na doc                                              | GET /webhooks (W1) devolve lista demonstrativa; doc consultada em https://www.juntosefaz.com.br/gateway/docs          | O webhook do Vitrine Pix (HMAC SHA-256 em x-signature, corpo bruto) é contrato interno do projeto, demonstrado por script local. Não é funcionalidade confirmada do gateway. |
| 8. O código Pix é apenas demonstrativo?                                                                 | Sim: prefixo SIMULATED_PIX_NOT_PAYABLE_ seguido do id; não é um BR Code (EMV) pagável                                                                 | SIMULATED_PIX_NOT_PAYABLE_payments_ecdcba279fcdbf6c                                                                   | Não há como pagar de verdade: o simulador (ENABLE_SIMULATOR) é necessário para demonstrar aprovação.                                                                         |
| 9. Diferença entre /payments e /pix?                                                                    | Mesmo formato de resposta; muda o prefixo do id (payments_ / pix_) e do pix_code. /pix sempre devolve pix_code; /payments devolve quando method é pix | POST /payments → id payments_ecdcba279fcdbf6c; POST /pix → id pix_d5c0f285f0144775                                    | Usamos /payments com method pix: um recurso só para criar, consultar e aplicar ações (cancel, refund).                                                                       |

### Respostas sanitizadas

<details><summary>C1 · GET /health → 200</summary>

Recebido:

```json
{
  "status": "ok",
  "environment": "staging",
  "simulated": true
}
```

</details>

<details><summary>C2 · GET /balance → 200</summary>

Recebido:

```json
{
  "simulated": true,
  "currency": "BRL",
  "available": 10000,
  "pending": 2500
}
```

</details>

<details><summary>A1 · GET /health → 401</summary>

Recebido:

```json
{
  "error": "invalid_token"
}
```

</details>

<details><summary>A2 · GET /balance → 401</summary>

Recebido:

```json
{
  "error": "invalid_token"
}
```

</details>

<details><summary>A3 · GET /balance → 401</summary>

Recebido:

```json
{
  "error": "invalid_token"
}
```

</details>

<details><summary>P1 · POST /payments → 201</summary>

Enviado:

```json
{
  "amount": 39.9,
  "currency": "BRL",
  "reference": "3f0a0b92-95ee-4381-b98f-757042b91466",
  "method": "pix",
  "name": "Usuario Teste",
  "email": "t***@example.com",
  "description": "Produto digital de teste"
}
```

Recebido:

```json
{
  "amount": 39.9,
  "currency": "BRL",
  "description": "Produto digital de teste",
  "name": "Usuario Teste",
  "email": "t***@example.com",
  "reference": "3f0a0b92-95ee-4381-b98f-757042b91466",
  "method": "pix",
  "id": "payments_ecdcba279fcdbf6c",
  "type": "payments",
  "status": "pending",
  "environment": "staging",
  "simulated": true,
  "created_at": "2026-11-28T00:21:15.087Z",
  "pix_code": "SIMULATED_PIX_NOT_PAYABLE_payments_ecdcba279fcdbf6c"
}
```

</details>

<details><summary>P2 · POST /payments → 201</summary>

Enviado:

```json
{
  "amount": 39.9,
  "currency": "BRL",
  "reference": "e9adc8e5-7310-4374-89ef-3b0ab62e60e4",
  "method": "pix",
  "name": "Usuario Teste",
  "email": "t***@example.com",
  "description": "Produto digital de teste",
  "status": "approved"
}
```

Recebido:

```json
{
  "amount": 39.9,
  "currency": "BRL",
  "description": "Produto digital de teste",
  "name": "Usuario Teste",
  "email": "t***@example.com",
  "reference": "e9adc8e5-7310-4374-89ef-3b0ab62e60e4",
  "method": "pix",
  "status": "approved",
  "id": "payments_8c3297807d50be2a",
  "type": "payments",
  "environment": "staging",
  "simulated": true,
  "created_at": "2026-11-28T00:21:15.390Z",
  "pix_code": "SIMULATED_PIX_NOT_PAYABLE_payments_8c3297807d50be2a"
}
```

</details>

<details><summary>P3 · POST /payments → 201</summary>

Enviado:

```json
{
  "amount": 39.9,
  "currency": "BRL",
  "reference": "38b7dc4f-3c16-4610-9190-54292a5d3ad2",
  "method": "pix",
  "name": "Usuario Teste",
  "email": "t***@example.com",
  "description": "Produto digital de teste",
  "status": "declined"
}
```

Recebido:

```json
{
  "amount": 39.9,
  "currency": "BRL",
  "description": "Produto digital de teste",
  "name": "Usuario Teste",
  "email": "t***@example.com",
  "reference": "38b7dc4f-3c16-4610-9190-54292a5d3ad2",
  "method": "pix",
  "status": "declined",
  "id": "payments_fb0a7418f4c35c3b",
  "type": "payments",
  "environment": "staging",
  "simulated": true,
  "created_at": "2026-11-28T00:21:15.704Z",
  "pix_code": "SIMULATED_PIX_NOT_PAYABLE_payments_fb0a7418f4c35c3b"
}
```

</details>

<details><summary>P4 · POST /payments → 201</summary>

Enviado:

```json
{
  "amount": 39.9,
  "currency": "BRL",
  "reference": "422a6cc0-551e-459e-8854-3c4b9dec06a4",
  "method": "pix",
  "name": "Usuario Teste",
  "email": "t***@example.com",
  "description": "Produto digital de teste",
  "status": "failed"
}
```

Recebido:

```json
{
  "amount": 39.9,
  "currency": "BRL",
  "description": "Produto digital de teste",
  "name": "Usuario Teste",
  "email": "t***@example.com",
  "reference": "422a6cc0-551e-459e-8854-3c4b9dec06a4",
  "method": "pix",
  "status": "failed",
  "id": "payments_c3db63b6f698a13d",
  "type": "payments",
  "environment": "staging",
  "simulated": true,
  "created_at": "2026-11-28T00:21:16.014Z",
  "pix_code": "SIMULATED_PIX_NOT_PAYABLE_payments_c3db63b6f698a13d"
}
```

</details>

<details><summary>P5 · POST /payments → 201</summary>

Enviado:

```json
{
  "amount": 39.9,
  "currency": "BRL",
  "reference": "dfc3d0f7-8d06-4a57-b3d7-94e0678eeac2",
  "method": "pix",
  "name": "Usuario Teste",
  "email": "t***@example.com",
  "description": "Produto digital de teste",
  "status": "captured"
}
```

Recebido:

```json
{
  "amount": 39.9,
  "currency": "BRL",
  "description": "Produto digital de teste",
  "name": "Usuario Teste",
  "email": "t***@example.com",
  "reference": "dfc3d0f7-8d06-4a57-b3d7-94e0678eeac2",
  "method": "pix",
  "status": "pending",
  "id": "payments_642b857dfb6b181e",
  "type": "payments",
  "environment": "staging",
  "simulated": true,
  "created_at": "2026-11-28T00:21:16.322Z",
  "pix_code": "SIMULATED_PIX_NOT_PAYABLE_payments_642b857dfb6b181e"
}
```

</details>

<details><summary>P6 · GET /payments → 200</summary>

Recebido:

```json
{
  "simulated": true,
  "data": [
    {
      "id": "payments_demo",
      "type": "payments",
      "status": "pending",
      "environment": "staging",
      "simulated": true,
      "created_at": "2026-11-28T00:21:16.630Z"
    }
  ],
  "total": 1
}
```

</details>

<details><summary>P7 · GET /payments/payments_ecdcba279fcdbf6c → 200</summary>

Recebido:

```json
{
  "id": "payments_ecdcba279fcdbf6c",
  "type": "payments",
  "status": "pending",
  "environment": "staging",
  "simulated": true,
  "created_at": "2026-11-28T00:21:16.952Z"
}
```

</details>

<details><summary>S1 · POST /payments/payments_ecdcba279fcdbf6c/approve → 200</summary>

Enviado:

```json
{ "reason": "validacao-fase-0" }
```

Recebido:

```json
{
  "reason": "validacao-fase-0",
  "id": "payments_ecdcba279fcdbf6c",
  "type": "payments",
  "status": "approved",
  "environment": "staging",
  "simulated": true,
  "created_at": "2026-11-28T00:21:17.255Z"
}
```

</details>

<details><summary>S2 · POST /payments/payments_ecdcba279fcdbf6c/decline → 200</summary>

Enviado:

```json
{ "reason": "validacao-fase-0" }
```

Recebido:

```json
{
  "reason": "validacao-fase-0",
  "id": "payments_ecdcba279fcdbf6c",
  "type": "payments",
  "status": "declined",
  "environment": "staging",
  "simulated": true,
  "created_at": "2026-11-28T00:21:17.585Z"
}
```

</details>

<details><summary>S3 · POST /payments/payments_ecdcba279fcdbf6c/cancel → 200</summary>

Enviado:

```json
{ "reason": "validacao-fase-0" }
```

Recebido:

```json
{
  "reason": "validacao-fase-0",
  "id": "payments_ecdcba279fcdbf6c",
  "type": "payments",
  "status": "cancelled",
  "environment": "staging",
  "simulated": true,
  "created_at": "2026-11-28T00:21:17.889Z"
}
```

</details>

<details><summary>S4 · POST /payments/payments_ecdcba279fcdbf6c/expire → 200</summary>

Enviado:

```json
{ "reason": "validacao-fase-0" }
```

Recebido:

```json
{
  "reason": "validacao-fase-0",
  "id": "payments_ecdcba279fcdbf6c",
  "type": "payments",
  "status": "expired",
  "environment": "staging",
  "simulated": true,
  "created_at": "2026-11-28T00:21:18.199Z"
}
```

</details>

<details><summary>S5 · POST /payments/payments_ecdcba279fcdbf6c/refund → 200</summary>

Enviado:

```json
{ "reason": "validacao-fase-0" }
```

Recebido:

```json
{
  "reason": "validacao-fase-0",
  "id": "payments_ecdcba279fcdbf6c",
  "type": "payments",
  "status": "refunded",
  "environment": "staging",
  "simulated": true,
  "created_at": "2026-11-28T00:21:18.504Z"
}
```

</details>

<details><summary>S6 · POST /payments/payments_ecdcba279fcdbf6c/retry → 200</summary>

Enviado:

```json
{ "reason": "validacao-fase-0" }
```

Recebido:

```json
{
  "reason": "validacao-fase-0",
  "id": "payments_ecdcba279fcdbf6c",
  "type": "payments",
  "status": "pending",
  "environment": "staging",
  "simulated": true,
  "created_at": "2026-11-28T00:21:18.810Z"
}
```

</details>

<details><summary>S7 · POST /payments/payments_ecdcba279fcdbf6c/confirm → 200</summary>

Enviado:

```json
{ "reason": "validacao-fase-0" }
```

Recebido:

```json
{
  "reason": "validacao-fase-0",
  "id": "payments_ecdcba279fcdbf6c",
  "type": "payments",
  "status": "confirmed",
  "environment": "staging",
  "simulated": true,
  "created_at": "2026-11-28T00:21:19.108Z"
}
```

</details>

<details><summary>S8 · POST /payments/payments_ecdcba279fcdbf6c/capture → 200</summary>

Enviado:

```json
{ "reason": "validacao-fase-0" }
```

Recebido:

```json
{
  "reason": "validacao-fase-0",
  "id": "payments_ecdcba279fcdbf6c",
  "type": "payments",
  "status": "captured",
  "environment": "staging",
  "simulated": true,
  "created_at": "2026-11-28T00:21:19.418Z"
}
```

</details>

<details><summary>X1 · POST /pix → 201</summary>

Enviado:

```json
{
  "amount": 39.9,
  "currency": "BRL",
  "reference": "c5ad3120-c2fe-44f6-94b8-ae3cedbbb0d9",
  "method": "pix",
  "name": "Usuario Teste",
  "email": "t***@example.com",
  "description": "Produto digital de teste"
}
```

Recebido:

```json
{
  "amount": 39.9,
  "currency": "BRL",
  "description": "Produto digital de teste",
  "name": "Usuario Teste",
  "email": "t***@example.com",
  "reference": "c5ad3120-c2fe-44f6-94b8-ae3cedbbb0d9",
  "method": "pix",
  "id": "pix_d5c0f285f0144775",
  "type": "pix",
  "status": "pending",
  "environment": "staging",
  "simulated": true,
  "created_at": "2026-11-28T00:21:19.725Z",
  "pix_code": "SIMULATED_PIX_NOT_PAYABLE_pix_d5c0f285f0144775"
}
```

</details>

<details><summary>X2 · GET /pix/pix_d5c0f285f0144775 → 200</summary>

Recebido:

```json
{
  "id": "pix_d5c0f285f0144775",
  "type": "pix",
  "status": "pending",
  "environment": "staging",
  "simulated": true,
  "created_at": "2026-11-28T00:21:20.049Z"
}
```

</details>

<details><summary>W1 · GET /webhooks → 200</summary>

Recebido:

```json
{
  "simulated": true,
  "data": [
    {
      "id": "webhooks_demo",
      "type": "webhooks",
      "status": "pending",
      "environment": "staging",
      "simulated": true,
      "created_at": "2026-11-28T00:21:20.362Z"
    }
  ],
  "total": 1
}
```

</details>

<details><summary>N1 · POST /payments → 401</summary>

Enviado:

```json
{
  "amount": 39.9,
  "currency": "BRL",
  "reference": "608989fb-d6dc-43c4-a06a-edd8ddf205bd",
  "method": "pix",
  "name": "Usuario Teste",
  "email": "t***@example.com",
  "description": "Produto digital de teste"
}
```

Recebido:

```json
{
  "error": "invalid_token"
}
```

</details>

<details><summary>N2 · POST /payments → 401</summary>

Enviado:

```json
{
  "amount": 39.9,
  "currency": "BRL",
  "reference": "7c14fd06-a5e7-49e4-86fa-1e4fabec346e",
  "method": "pix",
  "name": "Usuario Teste",
  "email": "t***@example.com",
  "description": "Produto digital de teste"
}
```

Recebido:

```json
{
  "error": "invalid_token"
}
```

</details>

<details><summary>N3 · POST /payments → 422</summary>

Enviado:

```json
{
  "amount": -10,
  "currency": "BRL",
  "reference": "a96ec892-ebc2-4800-98f4-9d1a17a6ac27",
  "method": "pix",
  "name": "Usuario Teste",
  "email": "t***@example.com",
  "description": "Produto digital de teste"
}
```

Recebido:

```json
{
  "error": "invalid_amount"
}
```

</details>

<details><summary>N4 · POST /payments → 422</summary>

Enviado:

```json
{
  "amount": 0,
  "currency": "BRL",
  "reference": "28275eb4-6b3e-4956-9ec2-a9ed3d70139f",
  "method": "pix",
  "name": "Usuario Teste",
  "email": "t***@example.com",
  "description": "Produto digital de teste"
}
```

Recebido:

```json
{
  "error": "invalid_amount"
}
```

</details>

<details><summary>N5 · POST /payments → 422</summary>

Enviado:

```json
{
  "amount": "39.9",
  "currency": "BRL",
  "reference": "4b1ee1ea-b136-475b-9ad4-261b14211074",
  "method": "pix",
  "name": "Usuario Teste",
  "email": "t***@example.com",
  "description": "Produto digital de teste"
}
```

Recebido:

```json
{
  "error": "invalid_amount"
}
```

</details>

<details><summary>N6 · POST /payments → 201</summary>

Enviado:

```json
{
  "currency": "BRL",
  "reference": "5578df95-839e-4ab5-a3c8-b773b0712535",
  "method": "pix",
  "name": "Usuario Teste",
  "email": "t***@example.com",
  "description": "Produto digital de teste"
}
```

Recebido:

```json
{
  "currency": "BRL",
  "description": "Produto digital de teste",
  "name": "Usuario Teste",
  "email": "t***@example.com",
  "reference": "5578df95-839e-4ab5-a3c8-b773b0712535",
  "method": "pix",
  "id": "payments_54571c518855d5ff",
  "type": "payments",
  "status": "pending",
  "environment": "staging",
  "simulated": true,
  "created_at": "2026-11-28T00:21:22.220Z",
  "pix_code": "SIMULATED_PIX_NOT_PAYABLE_payments_54571c518855d5ff"
}
```

</details>

<details><summary>N7 · POST /payments → 400</summary>

Enviado:

```json
{"amount": 39.9,
```

Recebido:

```json
{
  "error": "request_error"
}
```

</details>

<details><summary>N8 · GET /rota-que-nao-existe → 404</summary>

Recebido:

```json
{
  "error": "endpoint_not_found"
}
```

</details>

<details><summary>N9 · POST /payments → 201</summary>

Enviado:

```json
{
  "amount": 39.9,
  "currency": "BRL",
  "reference": "03825ec8-3afd-40ea-85bf-99fab7e04636",
  "method": "pix",
  "name": "Usuario Teste",
  "email": "t***@example.com",
  "description": "Produto digital de teste",
  "campo_inventado": "x",
  "cpf": "000.000.000-00"
}
```

Recebido:

```json
{
  "amount": 39.9,
  "currency": "BRL",
  "description": "Produto digital de teste",
  "name": "Usuario Teste",
  "email": "t***@example.com",
  "reference": "03825ec8-3afd-40ea-85bf-99fab7e04636",
  "method": "pix",
  "id": "payments_ef03bf6c708de6c4",
  "type": "payments",
  "status": "pending",
  "environment": "staging",
  "simulated": true,
  "created_at": "2026-11-28T00:21:23.197Z",
  "pix_code": "SIMULATED_PIX_NOT_PAYABLE_payments_ef03bf6c708de6c4"
}
```

</details>

<details><summary>N10 · POST /payments → 413</summary>

Enviado:

```json
payload de referência com description de 33 KB
```

Recebido:

```json
{
  "error": "request_error"
}
```

</details>

<!-- RESULTADOS:FIM -->
