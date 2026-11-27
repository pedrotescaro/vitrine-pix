# 001: Checkout Pix

Corpo da issue e insumo do Spec Kit para a feature 001.

## Specify

```
Loja de produtos digitais (e-books, cursos curtos, templates) com compra via Pix.

Como visitante, quero ver a lista de produtos com nome, descrição curta e preço,
abrir um produto e comprar informando nome e e-mail.

Ao enviar o formulário, o sistema registra o pagamento, solicita a cobrança Pix
ao gateway de pagamentos em ambiente de testes e me leva para uma página de
status. Nessa página vejo o produto, o valor, o código Pix com um botão para
copiar e o status atual (pendente, aprovado, recusado, falhou, cancelado,
expirado, reembolsado). A página se atualiza sozinha enquanto o pagamento
estiver pendente e para quando chegar a um status final.

Se algo der errado (dados inválidos, gateway fora do ar, demora na resposta),
vejo uma mensagem clara do que aconteceu e o que posso fazer, sem perder o que
já preenchi. Nunca posso ser cobrado duas vezes por clicar duas vezes.

O valor cobrado é sempre o preço do produto no sistema, não importa o que for
enviado pelo navegador. Credenciais do gateway nunca aparecem para o usuário
nem no repositório.

Também precisa existir uma API para criar e consultar pagamentos, e a
aplicação inteira deve subir com um único comando para quem for avaliar.

Fora do escopo desta feature: contas de usuário, histórico, webhooks.
```

## Clarify (respostas que eu já tenho)

- Método de pagamento: só Pix.
- Moeda: só BRL. Preço mínimo R$ 1,00, máximo R$ 10.000,00.
- Catálogo: 3 ou 4 produtos de seed, sem tela de cadastro de produto.
- Nome: 2 a 100 caracteres. E-mail: formato válido, até 254 caracteres. CPF não é pedido.
- Intervalo de atualização da página de status: 5 segundos, parando após 10 minutos ou em status final.
- Timeout de chamada ao gateway: 8 segundos. Até 2 novas tentativas só para 429 e 5xx.
- Se o gateway falhar depois de o pagamento ser registrado: pagamento vira "falhou" com o motivo guardado, e o usuário pode tentar de novo (gera outro pagamento).
- Clique duplo: botão desabilita no envio e o back-end usa o ID do nosso pagamento como `reference` no gateway.
- QR code: o gateway devolve só o código copia e cola. Gerar imagem de QR code é opcional, se sobrar tempo.

## Plan (acrescentar à base técnica)

```
Esta feature cria a base do projeto: estrutura, config com Zod, logger,
error handler, /health, Prisma com Product, Payment e PaymentEvent, seed,
Docker Compose, CI.

Payment: id uuid (também é o reference no gateway), productId, customerName,
customerEmail, amountCents int, currency 'BRL', method 'pix', status enum,
gatewayProvider, gatewayPaymentId, pixCode, failureReason, createdAt, updatedAt.
userId fica nullable (vira obrigatório na 002).

PaymentEvent: id, paymentId, fromStatus, toStatus, source, payload jsonb, createdAt.

Máquina de estados em src/modules/payments/status-machine.ts:
PENDING -> APPROVED | DECLINED | FAILED | CANCELLED | EXPIRED; APPROVED -> REFUNDED.

Rotas: GET /, GET /produtos/:slug, POST /produtos/:slug/comprar,
GET /pagamentos/:id, GET /api/v1/products, POST /api/v1/payments,
GET /api/v1/payments/:id, GET /health.

Mapeamento de erros do gateway: 401/503 -> 502 gateway_unavailable,
422 -> 400 invalid_amount, 429 -> retry e depois 503, timeout -> 504.
```
