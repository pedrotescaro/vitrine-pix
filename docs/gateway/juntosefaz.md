# Gateway Juntos Se Faz (staging)

Fonte: https://www.juntosefaz.com.br/gateway/docs (conferido em 27/11/2026). Respostas reais do staging ficam em `docs/gateway/samples.md` depois da Fase 0.

## Por que este gateway

Documentação pública, sandbox liberado no cadastro e é o gateway da própria empresa. A Pagsmile pede contato comercial, contrato e KYC antes de liberar o ambiente de testes, o que não cabe no prazo. A interface `PaymentGateway` deixa a Pagsmile plugável depois.

## Conexão

- Base URL: `https://www.juntosefaz.com.br/gateway/api/v1`
- Headers: `Authorization: Bearer <JUNTOSEFAZ_TOKEN>` e `Content-Type: application/json`
- Conta e token: https://www.juntosefaz.com.br/gateway/conta
- Rate limit: 120 requisições por minuto por IP (429 ao exceder, formato variável)
- Corpo máximo: 32 KB

## Endpoints usados

| Uso                   | Rota                                                            | Resposta            |
| --------------------- | --------------------------------------------------------------- | ------------------- |
| Criar                 | `POST /payments`                                                | 201                 |
| Consultar             | `GET /payments/:id`                                             | 200                 |
| Listar por referência | `GET /payments?reference=...`                                   | 200 (demonstrativo) |
| Cancelar              | `POST /payments/:id/cancel`                                     | 200, `cancelled`    |
| Reembolsar            | `POST /payments/:id/refund`                                     | 200, `refunded`     |
| Simular               | `POST /payments/:id/approve`, `/decline`, `/expire`, `/confirm` | 200                 |

Ações aceitam corpo opcional `{ "reason": "..." }`.

Exemplo de criação:

```json
{
  "amount": 39.9,
  "currency": "BRL",
  "reference": "<uuid do Payment>",
  "method": "pix",
  "name": "Fulano",
  "email": "fulano@exemplo.com",
  "description": "E-book X"
}
```

- Campos aceitos: `amount`, `currency`, `description`, `name`, `email`, `reference`, `customer_id`, `order_id`, `method`, `metadata`, `status` e outros. Nenhum é obrigatório; desconhecidos são ignorados.
- `amount` é validado só na criação: número finito positivo.
- `status` no corpo força o resultado da criação (`pending`, `approved`, `declined`, `failed`). Útil em teste manual.
- `pix_code` volta quando `method` é `pix`. É simulado e não pagável. Não vem imagem de QR code.
- Respostas trazem `"environment": "staging"` e `"simulated": true`.

## Erros

Formato `{ "error": "<código>" }`.

| HTTP | código              | causa                             | nosso mapeamento              |
| ---- | ------------------- | --------------------------------- | ----------------------------- |
| 400  | request_error       | JSON inválido                     | 500 interno (bug nosso)       |
| 401  | invalid_token       | token ausente ou inválido         | 502 gateway_unavailable + log |
| 404  | endpoint_not_found  | rota errada                       | 502 + log                     |
| 413  | request_error       | corpo acima de 32 KB              | 500 interno                   |
| 422  | invalid_amount      | amount inválido                   | 400 invalid_amount            |
| 429  | variável            | rate limit                        | retry, depois 503             |
| 500  | request_error       | erro interno                      | retry, depois 502             |
| 503  | sandbox_unavailable | token do servidor não configurado | 502                           |

## Limitações que mudam o design

1. **Não persiste.** `GET /payments/:id` devolve o ID informado com dados demonstrativos. O nosso banco é a fonte da verdade.
2. **Não valida estado.** Ações funcionam em qualquer estado. A máquina de estados é nossa.
3. **Sem idempotência documentada.** Usamos o UUID do Payment como `reference`.
4. **Webhook sem payload/assinatura documentados.** Existe CRUD em `/webhooks`, mas sem formato do evento. Ver decisão em `docs/DECISIONS.md`.
5. **Valor em decimal.** Convertemos de centavos só no adapter: `amountCents / 100`.

## Pontos confirmados na revisão de 27/11/2026

6. **Ids repetidos nos exemplos.** Todas as criações de exemplo usam o mesmo sufixo (`payments_0123456789abcdef`). Não supor que `id` é único: `gatewayPaymentId` fica sem índice único e a busca do webhook é pelo `reference`. Confirmar na Fase 0 criando dois pagamentos.
7. **`GET /payments/:id` é demonstrativo.** Devolve o id pedido com `status: "pending"`, sem consultar nada. A reconciliação ("atualizar status") só aplica mudança se o status for diferente e a transição for válida; no staging ela normalmente não muda nada.
8. **Ações disponíveis:** `approve`, `decline`, `cancel`, `capture`, `refund`, `expire`, `retry`, `confirm`. Resultado: approved, declined, cancelled, captured, refunded, expired, pending, confirmed. Usamos só approve, decline, cancel, refund e expire.
9. **`/webhooks` é CRUD simulado.** Não há entrega de eventos, payload, cabeçalhos nem assinatura documentados. O gateway nunca vai chamar a nossa URL.
10. **503 `sandbox_unavailable`** significa que o token do lado do servidor deles não está configurado. Não é culpa nossa; mapear para 502.
11. **Utilitários:** `GET /health` e `GET /balance` (com auth) existem. `GET /health` pode servir de checagem do token no boot ou no smoke test.
