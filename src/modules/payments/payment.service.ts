/**
 * Regras de negócio de pagamentos.
 *
 * Recebe tudo por injeção (repositórios, gateway, logger) e depende só da interface
 * `PaymentGateway`, nunca da Juntos Se Faz diretamente. Trocar de gateway não muda
 * este arquivo.
 *
 * Fluxo de criação (spec FR-004 a FR-007 e FR-013):
 *   1. busca o produto ativo (404 se não existir, sem criar nada);
 *   2. copia o preço do produto (nunca do cliente);
 *   3. grava PENDING ANTES de chamar o gateway: se o processo cair no meio, o banco
 *      sabe que a tentativa existiu;
 *   4. chama o gateway com reference = id do pagamento (idempotência);
 *   5. guarda id do gateway e Pix; aplica status final se o gateway já devolveu um;
 *   6. se o gateway falhar, marca FAILED com o motivo e devolve o erro com o paymentId.
 */
import { AppError } from "../../errors/app-error.js";
import type { PaymentEventSource, PaymentStatus } from "../../generated/prisma/enums.js";
import { GatewayError } from "../../gateways/gateway.errors.js";
import type { PaymentGateway } from "../../gateways/payment-gateway.js";
import type { Logger } from "../../lib/logger.js";
import type { ProductRepository } from "../products/product.repository.js";
import type {
  PaymentHistoryRow,
  PaymentRepository,
  PaymentWithProduct,
} from "./payment.repository.js";
import type { CreatePaymentInput } from "./payment.schemas.js";
import { assertTransition, isSettled } from "./status-machine.js";

/** Formato público de um pagamento (contracts/http-api.md). Sem e-mail do comprador. */
export interface PaymentDto {
  id: string;
  status: PaymentStatus;
  amountCents: number;
  currency: string;
  method: string;
  pixCode: string | null;
  failureReason: string | null;
  /** Dados do produto para a página de status (imagem pode ser null). */
  product: { slug: string; title: string; imageUrl: string | null };
  /** true quando o comprador já tem resposta (status diferente de PENDING). */
  isSettled: boolean;
  createdAt: string;
  updatedAt: string;
  events: PaymentEventDto[];
}

export interface PaymentEventDto {
  fromStatus: PaymentStatus | null;
  toStatus: PaymentStatus;
  source: PaymentEventSource;
  createdAt: string;
}

export interface PaymentHistoryItemDto {
  id: string;
  status: PaymentStatus;
  amountCents: number;
  currency: string;
  createdAt: string;
  product: { slug: string; title: string; imageUrl: string | null };
}

export interface PaymentHistoryDto {
  data: PaymentHistoryItemDto[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export const PAYMENT_HISTORY_PAGE_SIZE = 10;

function toHistoryItemDto(payment: PaymentHistoryRow): PaymentHistoryItemDto {
  return {
    ...payment,
    createdAt: payment.createdAt.toISOString(),
  };
}

export function toPaymentDto(payment: PaymentWithProduct): PaymentDto {
  return {
    id: payment.id,
    status: payment.status,
    amountCents: payment.amountCents,
    currency: payment.currency,
    method: payment.method,
    pixCode: payment.pixCode,
    failureReason: payment.failureReason,
    product: {
      slug: payment.product.slug,
      title: payment.product.title,
      imageUrl: payment.product.imageUrl,
    },
    isSettled: isSettled(payment.status),
    createdAt: payment.createdAt.toISOString(),
    updatedAt: payment.updatedAt.toISOString(),
    events: payment.events.map((event) => ({
      ...event,
      createdAt: event.createdAt.toISOString(),
    })),
  };
}

export interface PaymentServiceDependencies {
  payments: PaymentRepository;
  products: ProductRepository;
  gateway: PaymentGateway;
  logger: Logger;
}

export class PaymentService {
  constructor(private readonly deps: PaymentServiceDependencies) {}

  async createPayment(input: CreatePaymentInput, userId: string): Promise<PaymentDto> {
    const { payments, products, gateway, logger } = this.deps;

    const product = await products.findActiveById(input.productId);
    if (!product) {
      throw new AppError(404, "product_not_found", "Produto indisponível.");
    }

    const payment = await payments.createWithInitialEvent({
      userId,
      productId: product.id,
      customerName: input.customerName,
      customerEmail: input.customerEmail,
      amountCents: product.priceCents, // ⚠️ preço do banco, nunca do cliente
      currency: "BRL",
      method: "pix",
      gatewayProvider: gateway.provider,
    });
    const log = logger.child({ paymentId: payment.id });

    try {
      const charge = await gateway.createPayment({
        reference: payment.id,
        amountCents: payment.amountCents,
        currency: payment.currency,
        method: payment.method,
        customerName: payment.customerName,
        customerEmail: payment.customerEmail,
        description: product.title,
      });
      const fields = { gatewayPaymentId: charge.gatewayPaymentId, pixCode: charge.pixCode };

      if (charge.status === payment.status) {
        // Mesmo status (PENDING): não é transição, só guardamos os dados do gateway.
        await payments.saveGatewayFields(payment.id, fields);
      } else {
        // O gateway já decidiu (ex.: approved). Passa pela máquina de estados.
        assertTransition(payment.status, charge.status);
        await payments.transition({
          id: payment.id,
          from: payment.status,
          to: charge.status,
          source: "API",
          payload: { gatewayPaymentId: charge.gatewayPaymentId, gatewayStatus: charge.status },
          fields,
        });
      }
      log.info({ status: charge.status }, "pagamento criado no gateway");
    } catch (error) {
      const reason = error instanceof AppError ? error.code : "internal_error";
      await this.markFailed(payment.id, reason, log);

      if (error instanceof GatewayError) {
        // O cliente recebe o id para poder consultar o pagamento que falhou.
        throw error.withDetails([{ paymentId: payment.id }]);
      }
      throw error;
    }

    return this.getPayment(payment.id, userId);
  }

  async getPayment(id: string, userId: string): Promise<PaymentDto> {
    const payment = await this.deps.payments.findOwnedByIdWithProduct(id, userId);
    if (!payment) {
      throw new AppError(404, "payment_not_found", "Pagamento não encontrado.");
    }
    return toPaymentDto(payment);
  }

  async listPayments(userId: string, page: number): Promise<PaymentHistoryDto> {
    const pageSize = PAYMENT_HISTORY_PAGE_SIZE;
    const { items, total } = await this.deps.payments.listOwned(userId, page, pageSize);
    return {
      data: items.map(toHistoryItemDto),
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  /**
   * PENDING → FAILED com o motivo. Se até isso falhar (ex.: banco caiu), só loga:
   * o erro original é o que importa para o cliente.
   */
  private async markFailed(paymentId: string, reason: string, log: Logger): Promise<void> {
    try {
      await this.deps.payments.transition({
        id: paymentId,
        from: "PENDING",
        to: "FAILED",
        source: "API",
        payload: { reason },
        fields: { failureReason: reason },
      });
      log.warn({ reason }, "pagamento marcado como FAILED");
    } catch (markError) {
      log.error({ err: markError, reason }, "não foi possível marcar o pagamento como FAILED");
    }
  }
}
