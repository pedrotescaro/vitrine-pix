/**
 * Acesso a dados do webhook. Grava cada entrega e, quando permitido, a transição do pagamento.
 *
 * Idempotência resolvida pelo PostgreSQL, não por uma consulta antes de gravar:
 * o índice único parcial em `event_id` (só entregas autênticas e não duplicadas) faz a
 * segunda cópia de um evento falhar no INSERT, mesmo que as duas cheguem ao mesmo tempo.
 * Consultar antes ("já existe?") teria condição de corrida: as duas cópias diriam "não".
 */
import { Prisma } from "../../generated/prisma/client.js";
import type { PaymentStatus, WebhookDeliveryStatus } from "../../generated/prisma/enums.js";
import type { PrismaClient } from "../../lib/prisma.js";

export interface DeliveryResult {
  status: WebhookDeliveryStatus;
  paymentId: string | null;
}

export interface ApplyNotificationInput {
  eventId: string;
  reference: string;
  status: PaymentStatus;
  receivedAt: Date;
  /** Regra da máquina de estados, decidida pelo service. */
  canTransition: (from: PaymentStatus, to: PaymentStatus) => boolean;
}

/** Violação de índice único (P2002): outra entrega já reservou este `eventId`. */
function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

export class WebhookRepository {
  constructor(private readonly prisma: PrismaClient) {}

  /** Assinatura inválida: registra a tentativa sem ligar a nenhum pagamento. */
  async recordUnsigned(eventId: string, receivedAt: Date): Promise<void> {
    await this.prisma.webhookDelivery.create({
      data: {
        eventId,
        signatureValid: false,
        status: "REJECTED",
        receivedAt,
        processedAt: new Date(),
      },
    });
  }

  /** Corpo assinado, mas inválido. Uma cópia repetida vira IGNORED_DUPLICATE. */
  async recordInvalidPayload(eventId: string, receivedAt: Date): Promise<DeliveryResult> {
    try {
      await this.prisma.webhookDelivery.create({
        data: {
          eventId,
          signatureValid: true,
          status: "REJECTED",
          receivedAt,
          processedAt: new Date(),
        },
      });
      return { status: "REJECTED", paymentId: null };
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      return this.recordDuplicate(eventId, null, receivedAt);
    }
  }

  /**
   * Numa única transação: reserva o `eventId`, decide e aplica a transição e grava o
   * evento WEBHOOK. Se a reserva falhar (duplicata), nada da transação fica gravado e
   * registramos a tentativa como IGNORED_DUPLICATE.
   */
  async applyNotification(input: ApplyNotificationInput): Promise<DeliveryResult> {
    const { eventId, reference, status, receivedAt, canTransition } = input;
    try {
      return await this.prisma.$transaction(async (tx) => {
        // 1. Reserva a chave primeiro: uma cópia concorrente espera aqui e depois falha.
        const delivery = await tx.webhookDelivery.create({
          data: {
            eventId,
            signatureValid: true,
            status: "REJECTED",
            receivedAt,
            processedAt: receivedAt,
          },
        });

        // 2. Decide pelo estado salvo no NOSSO banco (fonte da verdade).
        const payment = await tx.payment.findUnique({
          where: { id: reference },
          select: { id: true, status: true },
        });
        let result: WebhookDeliveryStatus = "REJECTED";
        if (payment) {
          result = "IGNORED_INVALID_TRANSITION";
          if (canTransition(payment.status, status)) {
            // Trava otimista: só muda se ninguém mudou o status desde a leitura.
            const { count } = await tx.payment.updateMany({
              where: { id: payment.id, status: payment.status },
              data: { status },
            });
            if (count === 1) {
              await tx.paymentEvent.create({
                data: {
                  paymentId: payment.id,
                  fromStatus: payment.status,
                  toStatus: status,
                  source: "WEBHOOK",
                  payload: { eventId, deliveryId: delivery.id },
                },
              });
              result = "PROCESSED";
            }
          }
        }

        // 3. Fecha a entrega com o resultado final.
        await tx.webhookDelivery.update({
          where: { id: delivery.id },
          data: { status: result, paymentId: payment?.id ?? null, processedAt: new Date() },
        });
        return { status: result, paymentId: payment?.id ?? null };
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const payment = await this.prisma.payment.findUnique({
        where: { id: reference },
        select: { id: true },
      });
      return this.recordDuplicate(eventId, payment?.id ?? null, receivedAt);
    }
  }

  private async recordDuplicate(
    eventId: string,
    paymentId: string | null,
    receivedAt: Date,
  ): Promise<DeliveryResult> {
    await this.prisma.webhookDelivery.create({
      data: {
        eventId,
        paymentId,
        signatureValid: true,
        status: "IGNORED_DUPLICATE",
        receivedAt,
        processedAt: new Date(),
      },
    });
    return { status: "IGNORED_DUPLICATE", paymentId };
  }
}
