# 003: Webhook, reconciliação e simulador

## Specify

```
O status de um pagamento precisa mudar quando o gateway avisar ou quando o
comprador pedir uma verificação.

1. Notificação do gateway: o sistema recebe avisos de mudança de status,
   aceita só avisos autênticos, ignora avisos repetidos e nunca aplica uma
   mudança de status impossível (por exemplo, voltar de aprovado para pendente).
2. Verificação manual: na página do pagamento, o comprador pode clicar em
   "atualizar status" para o sistema consultar o gateway e reconciliar.
3. Cancelamento: o comprador pode cancelar um pagamento ainda pendente.
4. Simulador para avaliação: em desenvolvimento e na demo hospedada, quem avalia pode
   forçar aprovação, recusa ou expiração de um pagamento para ver o fluxo
   completo, já que o ambiente de testes não move dinheiro real.

Toda mudança aparece na linha do tempo do pagamento com a origem.
```

## Clarify

- A documentação do gateway não descreve assinatura de webhook. Decisão: HMAC SHA-256 do corpo bruto com `WEBHOOK_SECRET`, enviado no header `x-signature`, comparação em tempo constante. Registrar em DECISIONS.md.
- Idempotência: `eventId` do corpo; se não vier, hash SHA-256 do corpo.
- Webhook responde 200 em até 1 segundo; webhook com transição inválida é registrado e responde 200 (não adianta o gateway reenviar).
- Assinatura inválida: 401, sem detalhes.
- Simulador: ligado pela flag `ENABLE_SIMULATOR` (true em dev e na demo hospedada). Com a flag desligada a rota não é registrada (404). Exige login e só atua em pagamentos do próprio usuário.
- Botão "atualizar status": no máximo 1 clique a cada 10 segundos por pagamento.
- Cancelar: só PENDING. Nos outros estados, 409 com mensagem.

## Plan

```
WebhookDelivery: id, eventId unique, paymentId nullable, signatureValid bool,
status ('processed' | 'ignored_duplicate' | 'ignored_invalid_transition' | 'rejected'),
receivedAt, processedAt.

POST /api/v1/webhooks/juntosefaz usa express.raw() só nessa rota para validar o HMAC.
POST /api/v1/payments/:id/refresh chama gateway.getPayment e aplica transição.
POST /api/v1/payments/:id/cancel chama gateway.cancelPayment.
POST /dev/payments/:id/simulate { status } usa /payments/:id/approve | decline | expire
do gateway e aplica a transição localmente com source 'simulator'.
Script npm run webhook:send -- <paymentId> <status> assina e envia um webhook local.
Testes: assinatura válida/inválida, duplicado, transição inválida, rota dev ausente em produção.
```
