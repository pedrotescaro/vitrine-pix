/**
 * Regras do webhook do gateway (spec 003, US1).
 *
 * Ordem importa:
 *   1. assinatura sobre os bytes brutos; sem ela, nada do corpo é levado em conta;
 *   2. validação do corpo (Zod);
 *   3. chave idempotente (eventId ou impressão do corpo);
 *   4. transição pela máquina de estados, na mesma transação da entrega e do evento.
 *
 * Notificação autêntica sempre recebe 200, mesmo repetida, desconhecida ou impossível:
 * reenviar não a tornaria válida, e o resultado fica auditado em `webhook_deliveries`.
 */
import { AppError } from "../../errors/app-error.js";
import type { WebhookDeliveryStatus } from "../../generated/prisma/enums.js";
import type { Logger } from "../../lib/logger.js";
import { canTransition } from "../payments/status-machine.js";
import type { WebhookRepository } from "./repository.js";
import { bodyFingerprint, idempotencyKey, parseWebhookPayload } from "./schemas.js";
import { verifySignature } from "./signature.js";

export interface WebhookServiceDependencies {
  deliveries: WebhookRepository;
  secret: string;
  logger: Logger;
}

export interface IncomingWebhook {
  body: Buffer;
  signature: string | undefined;
  receivedAt: Date;
}

export class WebhookService {
  constructor(private readonly deps: WebhookServiceDependencies) {}

  async receive({ body, signature, receivedAt }: IncomingWebhook): Promise<WebhookDeliveryStatus> {
    const { deliveries, secret, logger } = this.deps;

    if (!verifySignature(body, signature, secret)) {
      // Corpo não confiável: a chave é só a impressão dos bytes, sem ler o JSON.
      await deliveries.recordUnsigned(bodyFingerprint(body), receivedAt);
      logger.warn("webhook com assinatura inválida");
      // Mensagem genérica: não dizemos se faltou o cabeçalho, se o formato ou o valor está errado.
      throw new AppError(401, "invalid_webhook_signature", "Assinatura do webhook inválida.");
    }

    const parsed = parseWebhookPayload(body);
    if (!parsed.success) {
      const result = await deliveries.recordInvalidPayload(bodyFingerprint(body), receivedAt);
      logger.warn({ result }, "webhook assinado com corpo inválido");
      throw new AppError(400, "validation_error", "Dados inválidos.", parsed.issues);
    }

    const { eventId, reference, status } = parsed.data;
    const result = await deliveries.applyNotification({
      eventId: idempotencyKey(eventId, body),
      reference,
      status,
      receivedAt,
      canTransition,
    });
    logger.info(
      { result: result.status, paymentId: result.paymentId, eventId, targetStatus: status },
      "webhook processado",
    );
    return result.status;
  }
}
