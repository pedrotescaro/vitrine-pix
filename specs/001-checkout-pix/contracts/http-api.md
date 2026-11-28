# Contrato HTTP: Checkout Pix (001)

Base da API JSON: `/api/v1`. Todas as respostas são `application/json; charset=utf-8`. Valores em centavos (inteiro).

## Formato de erro (todas as rotas)

```json
{
  "error": {
    "code": "validation_error",
    "message": "Dados inválidos.",
    "details": [{ "field": "email", "message": "E-mail inválido." }]
  }
}
```

| HTTP | code                        | Quando                                                                                                        |
| ---- | --------------------------- | ------------------------------------------------------------------------------------------------------------- |
| 400  | `validation_error`          | body, params ou query inválidos (`details` lista os campos)                                                   |
| 400  | `invalid_request`           | JSON malformado                                                                                               |
| 413  | `payload_too_large`         | corpo acima de 32 KB                                                                                          |
| 400  | `invalid_amount`            | o gateway recusou o valor (422 do gateway)                                                                    |
| 404  | `not_found`                 | rota inexistente                                                                                              |
| 404  | `product_not_found`         | produto inexistente ou inativo                                                                                |
| 404  | `payment_not_found`         | pagamento inexistente                                                                                         |
| 409  | `invalid_status_transition` | mudança de status não permitida                                                                               |
| 500  | `internal_error`            | erro inesperado (sem stack na resposta)                                                                       |
| 502  | `gateway_unavailable`       | gateway recusou credencial (401), rota errada (404), token não configurado (503) ou falhou após retries (5xx) |
| 503  | `gateway_rate_limited`      | gateway respondeu 429 depois dos retries                                                                      |
| 504  | `gateway_timeout`           | gateway não respondeu dentro de `JUNTOSEFAZ_TIMEOUT_MS`                                                       |

## GET /health

Fora de `/api/v1`.

- 200 `{ "status": "ok", "checks": { "database": "ok" }, "uptime": 12.3 }`
- 503 `{ "status": "error", "checks": { "database": "down" }, "uptime": 12.3 }`

## GET /api/v1/products

200:

```json
{
  "data": [
    {
      "id": "uuid",
      "slug": "ebook-node-do-zero",
      "title": "E-book Node do Zero",
      "description": "...",
      "priceCents": 3990,
      "imageUrl": "/img/products/ebook-node-do-zero.webp"
    }
  ]
}
```

Só produtos ativos, ordenados por título. Busca opcional: `?q=termo` filtra por título ou descrição, sem diferenciar maiúsculas (até 80 caracteres; acima disso, 400 `validation_error`).

## POST /api/v1/payments

Body (o que vier além disso é ignorado; `amount`/`amountCents` enviados pelo cliente **não** são usados):

```json
{ "productId": "uuid", "customerName": "Fulano de Tal", "customerEmail": "fulano@exemplo.com" }
```

Validação: `productId` UUID; `customerName` 2–100 caracteres (com trim); `customerEmail` e-mail até 254 (trim + minúsculas).

- 201: o pagamento (formato abaixo), com `status` `PENDING` ou o status final já devolvido pelo gateway.
- 400 `validation_error` · 404 `product_not_found`
- 502/503/504 de gateway: o pagamento fica gravado como `FAILED` com `failureReason`, e a resposta de erro traz `details: [{ "paymentId": "uuid" }]`.

## GET /api/v1/payments/:id

- 200:

```json
{
  "id": "uuid",
  "status": "PENDING",
  "amountCents": 3990,
  "currency": "BRL",
  "method": "pix",
  "pixCode": "SIMULATED_PIX_NOT_PAYABLE_...",
  "failureReason": null,
  "product": {
    "slug": "ebook-node-do-zero",
    "title": "E-book Node do Zero",
    "imageUrl": "/img/products/ebook-node-do-zero.webp"
  },
  "isSettled": false,
  "createdAt": "2026-11-27T12:00:00.000Z",
  "updatedAt": "2026-11-27T12:00:00.000Z"
}
```

- 400 `validation_error` (id não é UUID) · 404 `payment_not_found`

`isSettled` é `true` quando o status é diferente de `PENDING`: o comprador já tem uma resposta e a página de status pode parar de consultar. (APPROVED não é status final na máquina de estados, porque ainda pode virar REFUNDED, mas a compra está resolvida.)

`customerEmail` não é devolvido (dado pessoal desnecessário para o polling). Nesta feature não há dono do pagamento: o UUID funciona como identificador difícil de adivinhar. A checagem de dono entra na 002.

## Chamada ao gateway (saída)

Conforme `docs/gateway/juntosefaz.md`:

```
POST {JUNTOSEFAZ_BASE_URL}/payments
Authorization: Bearer {JUNTOSEFAZ_TOKEN}
{ "amount": 39.9, "currency": "BRL", "reference": "<payment.id>", "method": "pix",
  "name": "<customerName>", "email": "<customerEmail>", "description": "<product.title>" }
```

Timeout de 8 s por tentativa; até 2 retries com backoff (300 ms, 900 ms) só para 429 e 5xx.
