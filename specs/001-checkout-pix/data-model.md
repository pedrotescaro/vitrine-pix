# Data Model: Checkout Pix (001)

Tabelas e colunas em `snake_case` no banco (`@map`), campos em `camelCase` no código. Ids em UUID. Datas em UTC (`timestamptz`).

## Product (`products`)

| Campo       | Tipo        | Regras                                                                                                                   |
| ----------- | ----------- | ------------------------------------------------------------------------------------------------------------------------ |
| id          | uuid        | PK, gerado pelo banco                                                                                                    |
| slug        | text        | único; minúsculas, números e hífen; usado na URL `/produtos/:slug`                                                       |
| title       | text        | 2 a 120 caracteres                                                                                                       |
| description | text        | texto completo; a vitrine mostra um resumo                                                                               |
| priceCents  | int         | 100 a 1.000.000 (R$ 1,00 a R$ 10.000,00)                                                                                 |
| imageUrl    | text?       | caminho da imagem de capa servida pelo app (`/img/products/<slug>.webp`); nulo = placeholder (migration `product_image`) |
| active      | boolean     | padrão `true`; inativo não aparece e não pode ser comprado                                                               |
| createdAt   | timestamptz | padrão `now()`                                                                                                           |

Seed: 4 produtos (e-book, curso curto, template, kit), inseridos com upsert por `slug` (rodar duas vezes não duplica).

## Payment (`payments`)

| Campo                 | Tipo          | Regras                                                                       |
| --------------------- | ------------- | ---------------------------------------------------------------------------- |
| id                    | uuid          | PK; também é o `reference` enviado ao gateway (idempotência)                 |
| userId                | uuid?         | nulo nesta feature; preenchido a partir da 002                               |
| productId             | uuid          | FK → products.id                                                             |
| customerName          | text          | 2 a 100 caracteres, sem espaços nas pontas                                   |
| customerEmail         | text          | e-mail válido, até 254 caracteres, minúsculo                                 |
| amountCents           | int           | copiado de `product.priceCents` na criação; nunca vem do cliente             |
| currency              | text          | `BRL`                                                                        |
| method                | text          | `pix`                                                                        |
| status                | PaymentStatus | padrão `PENDING`                                                             |
| gatewayProvider       | text          | `juntosefaz`                                                                 |
| gatewayPaymentId      | text?         | id devolvido pelo gateway. **Sem unique**: o staging repete ids nos exemplos |
| pixCode               | text?         | código copia e cola devolvido pelo gateway                                   |
| failureReason         | text?         | motivo curto quando `FAILED` (ex.: `gateway_timeout`)                        |
| createdAt / updatedAt | timestamptz   | `updatedAt` automático                                                       |

Índices: `userId`, `gatewayPaymentId`, `productId`.

## PaymentEvent (`payment_events`)

| Campo      | Tipo               | Regras                                                                      |
| ---------- | ------------------ | --------------------------------------------------------------------------- |
| id         | uuid               | PK                                                                          |
| paymentId  | uuid               | FK → payments.id, `onDelete: Cascade`                                       |
| fromStatus | PaymentStatus?     | nulo no evento de criação                                                   |
| toStatus   | PaymentStatus      |                                                                             |
| source     | PaymentEventSource | `API`, `WEBHOOK`, `POLL`, `MANUAL`, `SIMULATOR`                             |
| payload    | jsonb?             | contexto sem dados sensíveis (nada de token, e-mail completo ou cabeçalhos) |
| createdAt  | timestamptz        | padrão `now()`                                                              |

Índice: `(paymentId, createdAt)` para a linha do tempo.

## Enums

```
PaymentStatus      = PENDING | APPROVED | DECLINED | FAILED | CANCELLED | EXPIRED | REFUNDED
PaymentEventSource = API | WEBHOOK | POLL | MANUAL | SIMULATOR
```

## Máquina de estados

```
PENDING  ──► APPROVED ──► REFUNDED
   │
   ├──► DECLINED   (final)
   ├──► FAILED     (final)
   ├──► CANCELLED  (final)
   └──► EXPIRED    (final)
```

- Qualquer outra transição é rejeitada (`409 invalid_status_transition`).
- Repetir o mesmo status (ex.: PENDING → PENDING) não é transição: o sistema ignora e não cria evento.
- Toda transição aceita grava o `Payment.status` e um `PaymentEvent` **na mesma transação**.

## Fora desta feature

- `User` e a obrigatoriedade de `Payment.userId`: feature 002.
- `WebhookDelivery`: feature 003.
