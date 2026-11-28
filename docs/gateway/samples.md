# Respostas reais do staging (Fase 0)

Coletadas em 2026-11-27T23:36:40.073Z com `npm run gateway:samples` (scripts/gateway-samples.ts).
O token foi substituído por `[REDACTED]`. Nenhum dado real de pagamento: o staging é simulado.

> Respostas de **todas** as rotas validadas (`/health`, `/balance`, as 8 ações, `/pix`, `/webhooks` e os testes de erro) estão no [TEST_REPORT.md](TEST_REPORT.md), seção "Respostas sanitizadas", geradas por `npm run gateway:smoke`.

## Conclusões automáticas

| Pergunta                                 | Resposta                                                        |
| ---------------------------------------- | --------------------------------------------------------------- |
| O `id` muda entre duas criações?         | sim (`payments_4fcb128a6ea54d97` / `payments_006fc9476836094f`) |
| O `reference` enviado volta na resposta? | sim                                                             |
| O `pix_code` vem na criação?             | sim                                                             |

## Criar pagamento Pix

`POST /payments` → **201** (959 ms)

Corpo enviado:

```json
{
  "amount": 39.9,
  "currency": "BRL",
  "reference": "fase0-1795822595535-1",
  "method": "pix",
  "name": "Comprador Teste",
  "email": "comprador@exemplo.com",
  "description": "E-book Node.js do Zero"
}
```

Cabeçalhos relevantes: `content-type: application/json; charset=utf-8`, `ratelimit: "120-in-1min"; r=119; t=60`, `ratelimit-policy: "120-in-1min"; q=120; w=60; pk=:ZDQzOTM5NTM4NGNj:`

Resposta:

```json
{
  "amount": 39.9,
  "currency": "BRL",
  "description": "E-book Node.js do Zero",
  "name": "Comprador Teste",
  "email": "comprador@exemplo.com",
  "reference": "fase0-1795822595535-1",
  "method": "pix",
  "id": "payments_4fcb128a6ea54d97",
  "type": "payments",
  "status": "pending",
  "environment": "staging",
  "simulated": true,
  "created_at": "2026-11-27T23:36:36.011Z",
  "pix_code": "SIMULATED_PIX_NOT_PAYABLE_payments_4fcb128a6ea54d97"
}
```

## Criar um segundo pagamento (o id muda?)

`POST /payments` → **201** (685 ms)

Corpo enviado:

```json
{
  "amount": 39.9,
  "currency": "BRL",
  "reference": "fase0-1795822595535-2",
  "method": "pix",
  "name": "Comprador Teste",
  "email": "comprador@exemplo.com",
  "description": "E-book Node.js do Zero"
}
```

Cabeçalhos relevantes: `content-type: application/json; charset=utf-8`, `ratelimit: "120-in-1min"; r=118; t=60`, `ratelimit-policy: "120-in-1min"; q=120; w=60; pk=:ZDQzOTM5NTM4NGNj:`

Resposta:

```json
{
  "amount": 39.9,
  "currency": "BRL",
  "description": "E-book Node.js do Zero",
  "name": "Comprador Teste",
  "email": "comprador@exemplo.com",
  "reference": "fase0-1795822595535-2",
  "method": "pix",
  "id": "payments_006fc9476836094f",
  "type": "payments",
  "status": "pending",
  "environment": "staging",
  "simulated": true,
  "created_at": "2026-11-27T23:36:36.766Z",
  "pix_code": "SIMULATED_PIX_NOT_PAYABLE_payments_006fc9476836094f"
}
```

## Consultar pagamento por id

`GET /payments/payments_4fcb128a6ea54d97` → **200** (398 ms)

Cabeçalhos relevantes: `content-type: application/json; charset=utf-8`, `ratelimit: "120-in-1min"; r=117; t=59`, `ratelimit-policy: "120-in-1min"; q=120; w=60; pk=:ZDQzOTM5NTM4NGNj:`

Resposta:

```json
{
  "id": "payments_4fcb128a6ea54d97",
  "type": "payments",
  "status": "pending",
  "environment": "staging",
  "simulated": true,
  "created_at": "2026-11-27T23:36:37.095Z"
}
```

## Listar por reference

`GET /payments?reference=fase0-1795822595535-1` → **200** (216 ms)

Cabeçalhos relevantes: `content-type: application/json; charset=utf-8`, `ratelimit: "120-in-1min"; r=116; t=59`, `ratelimit-policy: "120-in-1min"; q=120; w=60; pk=:ZDQzOTM5NTM4NGNj:`

Resposta:

```json
{
  "simulated": true,
  "data": [
    {
      "reference": "fase0-1795822595535-1",
      "id": "payments_demo",
      "type": "payments",
      "status": "pending",
      "environment": "staging",
      "simulated": true,
      "created_at": "2026-11-27T23:36:37.504Z"
    }
  ],
  "total": 1
}
```

## Aprovar (ação de simulação)

`POST /payments/payments_4fcb128a6ea54d97/approve` → **200** (413 ms)

Corpo enviado:

```json
{
  "reason": "fase0"
}
```

Cabeçalhos relevantes: `content-type: application/json; charset=utf-8`, `ratelimit: "120-in-1min"; r=115; t=59`, `ratelimit-policy: "120-in-1min"; q=120; w=60; pk=:ZDQzOTM5NTM4NGNj:`

Resposta:

```json
{
  "reason": "fase0",
  "id": "payments_4fcb128a6ea54d97",
  "type": "payments",
  "status": "approved",
  "environment": "staging",
  "simulated": true,
  "created_at": "2026-11-27T23:36:37.728Z"
}
```

## Cancelar (ação)

`POST /payments/payments_4fcb128a6ea54d97/cancel` → **200** (215 ms)

Corpo enviado:

```json
{
  "reason": "fase0"
}
```

Cabeçalhos relevantes: `content-type: application/json; charset=utf-8`, `ratelimit: "120-in-1min"; r=114; t=58`, `ratelimit-policy: "120-in-1min"; q=120; w=60; pk=:ZDQzOTM5NTM4NGNj:`

Resposta:

```json
{
  "reason": "fase0",
  "id": "payments_4fcb128a6ea54d97",
  "type": "payments",
  "status": "cancelled",
  "environment": "staging",
  "simulated": true,
  "created_at": "2026-11-27T23:36:38.133Z"
}
```

## Criar já aprovado (campo status força o resultado)

`POST /payments` → **201** (229 ms)

Corpo enviado:

```json
{
  "amount": 39.9,
  "currency": "BRL",
  "reference": "fase0-1795822595535-3",
  "method": "pix",
  "name": "Comprador Teste",
  "email": "comprador@exemplo.com",
  "description": "E-book Node.js do Zero",
  "status": "approved"
}
```

Cabeçalhos relevantes: `content-type: application/json; charset=utf-8`, `ratelimit: "120-in-1min"; r=113; t=58`, `ratelimit-policy: "120-in-1min"; q=120; w=60; pk=:ZDQzOTM5NTM4NGNj:`

Resposta:

```json
{
  "amount": 39.9,
  "currency": "BRL",
  "description": "E-book Node.js do Zero",
  "name": "Comprador Teste",
  "email": "comprador@exemplo.com",
  "reference": "fase0-1795822595535-3",
  "method": "pix",
  "status": "approved",
  "id": "payments_87cad67c63536add",
  "type": "payments",
  "environment": "staging",
  "simulated": true,
  "created_at": "2026-11-27T23:36:38.343Z",
  "pix_code": "SIMULATED_PIX_NOT_PAYABLE_payments_87cad67c63536add"
}
```

## Valor inválido (amount 0)

`POST /payments` → **422** (220 ms)

Corpo enviado:

```json
{
  "amount": 0,
  "currency": "BRL",
  "reference": "fase0-1795822595535-4",
  "method": "pix",
  "name": "Comprador Teste",
  "email": "comprador@exemplo.com",
  "description": "E-book Node.js do Zero"
}
```

Cabeçalhos relevantes: `content-type: application/json; charset=utf-8`, `ratelimit: "120-in-1min"; r=112; t=58`, `ratelimit-policy: "120-in-1min"; q=120; w=60; pk=:ZDQzOTM5NTM4NGNj:`

Resposta:

```json
{
  "error": "invalid_amount"
}
```

## Token errado

`POST /payments` → **401** (392 ms)

Corpo enviado:

```json
{
  "amount": 39.9,
  "currency": "BRL",
  "reference": "fase0-1795822595535-5",
  "method": "pix",
  "name": "Comprador Teste",
  "email": "comprador@exemplo.com",
  "description": "E-book Node.js do Zero"
}
```

Cabeçalhos relevantes: `content-type: application/json; charset=utf-8`, `ratelimit: "120-in-1min"; r=111; t=58`, `ratelimit-policy: "120-in-1min"; q=120; w=60; pk=:ZDQzOTM5NTM4NGNj:`

Resposta:

```json
{
  "error": "invalid_token"
}
```

## Rota inexistente

`GET /nao-existe` → **404** (401 ms)

Cabeçalhos relevantes: `content-type: application/json; charset=utf-8`, `ratelimit: "120-in-1min"; r=110; t=57`, `ratelimit-policy: "120-in-1min"; q=120; w=60; pk=:ZDQzOTM5NTM4NGNj:`

Resposta:

```json
{
  "error": "endpoint_not_found"
}
```

## Health do gateway

`GET /health` → **200** (408 ms)

Cabeçalhos relevantes: `content-type: application/json; charset=utf-8`, `ratelimit: "120-in-1min"; r=109; t=57`, `ratelimit-policy: "120-in-1min"; q=120; w=60; pk=:ZDQzOTM5NTM4NGNj:`

Resposta:

```json
{
  "status": "ok",
  "environment": "staging",
  "simulated": true
}
```
