# Contrato HTTP · Webhook, reconciliação e simulador

Base `/api/v1`. Erros preservam `{ "error": { "code", "message", "details" } }`. Pagamentos ausentes, legados ou de outra conta recebem 404 `payment_not_found`.

## POST `/webhooks/juntosefaz`

Não usa sessão. Exige `Content-Type: application/json` e `x-signature` com HMAC SHA-256 hexadecimal do corpo bruto. Corpo máximo de 32 KB.

```json
{
  "eventId": "evt_demo_001",
  "reference": "8ebd9bc0-ab20-4dc1-a5bb-4e64659eaccf",
  "status": "approved"
}
```

`eventId` é opcional; na ausência, a impressão do corpo vira a chave. `reference` é o UUID local do pagamento. `status` aceita `pending`, `approved`, `declined`, `failed`, `cancelled`, `expired` e `refunded`; a máquina local decide se a transição é possível.

| Situação                             | HTTP | Corpo resumido                                                 |
| ------------------------------------ | ---- | -------------------------------------------------------------- |
| Mudança aplicada                     | 200  | `{ "received": true, "status": "processed" }`                  |
| Evento repetido                      | 200  | `{ "received": true, "status": "ignored_duplicate" }`          |
| Transição impossível                 | 200  | `{ "received": true, "status": "ignored_invalid_transition" }` |
| Referência não encontrada            | 200  | `{ "received": true, "status": "rejected" }`                   |
| Assinatura ausente, inválida ou ruim | 401  | `invalid_webhook_signature`, sem detalhes de comparação        |
| JSON ou campos inválidos             | 400  | `validation_error`                                             |
| Corpo acima de 32 KB                 | 413  | erro padronizado                                               |

## POST `/payments/:id/refresh`

Exige sessão e `application/json`. Corpo `{}`. Consulta o gateway usando o identificador já salvo. Retorna 200 com `PaymentDto`, mesmo quando o status não muda.

| Situação                         | HTTP        | Código                      |
| -------------------------------- | ----------- | --------------------------- |
| Estado consultado                | 200         | `PaymentDto`                |
| Sessão ausente                   | 401         | `unauthenticated`           |
| Pagamento invisível              | 404         | `payment_not_found`         |
| Segunda consulta em 10 segundos  | 429         | `rate_limited`              |
| Transição informada é impossível | 409         | `invalid_status_transition` |
| Pagamento sem id do gateway      | 409         | `payment_not_synced`        |
| Provedor indisponível ou lento   | 502/503/504 | erro de gateway existente   |

## POST `/payments/:id/cancel`

Exige sessão e `application/json`. Corpo `{ "reason": "texto opcional" }`, com razão de 1 a 200 caracteres quando presente. Valida `PENDING` antes de chamar o gateway. Sucesso retorna 200 com `PaymentDto` em `CANCELLED`.

Erros: 400 em UUID/body; 401 sem sessão; 404 invisível; 409 se não estiver pendente (`invalid_status_transition`) ou sem id do gateway (`payment_not_synced`); 415 sem JSON; erros de gateway preservam o mapeamento atual, com mensagem de que nada foi alterado. Se o status mudar entre a consulta e a gravação, a trava otimista responde 409.

## POST `/dev/payments/:id/simulate`

Existe somente quando `ENABLE_SIMULATOR=true`. Exige sessão, `application/json` e dono do pagamento.

```json
{ "status": "APPROVED" }
```

`status` aceita `APPROVED`, `DECLINED` ou `EXPIRED`. Valida `PENDING` antes de chamar a ação correspondente do adapter. Sucesso retorna 200 com `PaymentDto`; flag desligada retorna 404 porque a rota não é montada.

## Documentação

- `GET /docs` serve a interface navegável sem exigir sessão.
- `GET /openapi.yaml` serve o documento fonte.
- O documento descreve todas as rotas existentes, cookie de sessão, `x-signature`, schemas, exemplos fictícios e erros. Não contém valores de credencial.
