# Modelo de dados · Webhook, reconciliação e simulador

## WebhookDelivery (`webhook_deliveries`)

Cada linha registra uma tentativa de entrega. Reenvios compartilham o `eventId` e recebem um novo `id`.

| Campo            | Tipo e regra                                                                                          |
| ---------------- | ----------------------------------------------------------------------------------------------------- |
| `id`             | UUID, chave primária.                                                                                 |
| `eventId`        | Texto obrigatório. Usa o identificador recebido ou `sha256:<hash-do-corpo>` quando ele não existe.    |
| `paymentId`      | UUID opcional, FK para `Payment`; nulo quando a referência é desconhecida ou o corpo não é confiável. |
| `signatureValid` | Booleano obrigatório. Nunca armazena a assinatura nem o segredo.                                      |
| `status`         | `WebhookDeliveryStatus`, resultado final do processamento.                                            |
| `receivedAt`     | Instante em que o corpo chegou.                                                                       |
| `processedAt`    | Instante em que o resultado final foi decidido.                                                       |

O índice único parcial em `eventId` considera apenas as linhas com `signatureValid = true AND status <> IGNORED_DUPLICATE`. Assinaturas inválidas ficam fora da disputa pela chave. Há também um índice em `paymentId, receivedAt`. A relação com pagamento usa `onDelete: SetNull`, preservando auditoria se uma compra puder ser removida no futuro.

## WebhookDeliveryStatus

| Valor                        | Significado                                                         |
| ---------------------------- | ------------------------------------------------------------------- |
| `PROCESSED`                  | Notificação autêntica aplicou uma transição.                        |
| `IGNORED_DUPLICATE`          | A chave já havia sido processada; nenhuma nova transição ocorreu.   |
| `IGNORED_INVALID_TRANSITION` | A notificação era autêntica, mas a máquina local recusou a mudança. |
| `REJECTED`                   | Assinatura, corpo ou referência não permitiu aplicar a notificação. |

## Payment e PaymentEvent

As tabelas existentes não ganham campos novos.

- `Payment.status` continua obedecendo `PENDING → APPROVED | DECLINED | FAILED | CANCELLED | EXPIRED` e `APPROVED → REFUNDED`.
- `Payment.gatewayPaymentId` precisa existir para consulta, cancelamento e simulação. Ausência produz erro seguro, sem inventar identificador.
- `PaymentEvent.source` usa `WEBHOOK` para notificação, `POLL` para atualização manual, `MANUAL` para cancelamento e `SIMULATOR` para demonstração.
- A transição e o evento permanecem na mesma transação, com `fromStatus` na condição de atualização.

## Ciclos de processamento

### Webhook

1. Capturar bytes e horário de recebimento.
2. Calcular a chave idempotente e verificar assinatura.
3. Rejeitar assinatura inválida sem interpretar dados como autoridade.
4. Validar o corpo, localizar o pagamento por `reference` e decidir a transição.
5. Gravar entrega e, quando permitido, pagamento e evento de forma atômica.
6. Em conflito no índice parcial, gravar uma nova tentativa `IGNORED_DUPLICATE` antes de responder.

### Ação da conta

1. Validar sessão, UUID, JSON ou CSRF e propriedade.
2. Aplicar limite de atualização quando for reconciliação.
3. Validar o estado local antes de uma ação mutável.
4. Chamar o adapter.
5. Aplicar somente estado diferente e permitido; mesmo estado é sucesso sem novo evento.
