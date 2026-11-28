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
 *
 * Ações sobre um pagamento existente (feature 003): atualizar status, cancelar e simular.
 * Todas seguem a mesma ordem: dono → estado local → gateway → transição com trava otimista.
 * Se o gateway falhar, nada muda no banco (o pagamento continua como estava).
 */
import { AppError } from "../../errors/app-error.js";
import type { PaymentEventSource, PaymentStatus } from "../../generated/prisma/enums.js";
import { GatewayError } from "../../gateways/gateway.errors.js";
import type {
  GatewayPayment,
  PaymentGateway,
  SimulatedOutcome,
} from "../../gateways/payment-gateway.js";
import type { Logger } from "../../lib/logger.js";
import type { ProductRepository } from "../products/product.repository.js";
import type {
  PaymentHistoryRow,
  PaymentRepository,
  PaymentWithProduct,
} from "./payment.repository.js";
import type { CreatePaymentInput } from "./payment.schemas.js";
import { assertTransition, canTransition, isSettled } from "./status-machine.js";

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

/** Resultado da reconciliação: `changed` diz se o status mudou (para o aviso da página). */
export interface RefreshResult {
  payment: PaymentDto;
  changed: boolean;
}

/** Quais ações a página do pagamento pode oferecer agora. */
export interface PaymentActions {
  /** Há id do gateway e o status ainda pode mudar (PENDING ou APPROVED). */
  canRefresh: boolean;
  /** Só pagamento pendente com cobrança no gateway. */
  canCancel: boolean;
  /** Mesma regra do cancelamento; a página só mostra se o modo demonstração estiver ligado. */
  canSimulate: boolean;
}

const notFound = () => new AppError(404, "payment_not_found", "Pagamento não encontrado.");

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
    return toPaymentDto(await this.findOwned(id, userId));
  }

  /** Pagamento + ações disponíveis, para a página de status. */
  async getPaymentPage(
    id: string,
    userId: string,
  ): Promise<{ payment: PaymentDto; actions: PaymentActions }> {
    const payment = await this.findOwned(id, userId);
    const synced = payment.gatewayPaymentId !== null;
    const pending = payment.status === "PENDING";
    return {
      payment: toPaymentDto(payment),
      actions: {
        canRefresh: synced && (pending || payment.status === "APPROVED"),
        canCancel: synced && pending,
        canSimulate: synced && pending,
      },
    };
  }

  /**
   * "Atualizar status": consulta o gateway e aplica o novo status se for permitido.
   * Mesmo status é sucesso sem evento. O staging costuma responder sempre `pending`
   * (docs/gateway/juntosefaz.md), então na demo isso normalmente confirma o estado.
   */
  async refreshPayment(id: string, userId: string): Promise<RefreshResult> {
    const payment = await this.findOwned(id, userId);
    const remote = await this.callGateway(payment, (gatewayId) =>
      this.deps.gateway.getPayment(gatewayId),
    );

    if (remote.status === payment.status) {
      return { payment: toPaymentDto(payment), changed: false };
    }
    assertTransition(payment.status, remote.status);
    await this.deps.payments.transition({
      id: payment.id,
      from: payment.status,
      to: remote.status,
      source: "POLL",
      payload: { gatewayStatus: remote.status },
    });
    return { payment: await this.getPayment(id, userId), changed: true };
  }

  /** Cancela um pagamento pendente. Valida o estado ANTES de chamar o gateway. */
  async cancelPayment(id: string, userId: string, reason?: string): Promise<PaymentDto> {
    const payment = await this.findOwned(id, userId);
    // O staging cancela em qualquer estado; a nossa máquina de estados é quem decide.
    assertTransition(payment.status, "CANCELLED");
    const remote = await this.callGateway(payment, (gatewayId) =>
      this.deps.gateway.cancelPayment(gatewayId, reason),
    );
    await this.applyConfirmed(payment, remote, "CANCELLED", "MANUAL", reason ? { reason } : {});
    return this.getPayment(id, userId);
  }

  /** Modo demonstração: aprova, recusa ou expira um pagamento pendente. */
  async simulatePayment(
    id: string,
    userId: string,
    outcome: SimulatedOutcome,
  ): Promise<PaymentDto> {
    const payment = await this.findOwned(id, userId);
    assertTransition(payment.status, outcome);
    const remote = await this.callGateway(payment, (gatewayId) =>
      this.deps.gateway.simulate(gatewayId, outcome),
    );
    await this.applyConfirmed(payment, remote, outcome, "SIMULATOR", {});
    return this.getPayment(id, userId);
  }

  /** Dono, legado e inexistente: o mesmo 404, sem revelar se o pagamento existe. */
  private async findOwned(id: string, userId: string): Promise<PaymentWithProduct> {
    const payment = await this.deps.payments.findOwnedByIdWithProduct(id, userId);
    if (!payment) throw notFound();
    return payment;
  }

  /** Chama o gateway pelo id salvo. Sem id, não inventamos um: a cobrança não chegou lá. */
  private async callGateway(
    payment: PaymentWithProduct,
    call: (gatewayPaymentId: string) => Promise<GatewayPayment>,
  ): Promise<GatewayPayment> {
    if (!payment.gatewayPaymentId) {
      throw new AppError(
        409,
        "payment_not_synced",
        "Este pagamento não tem cobrança no serviço de pagamento para consultar.",
      );
    }
    try {
      return await call(payment.gatewayPaymentId);
    } catch (error) {
      throw error instanceof GatewayError ? error.duringAction() : error;
    }
  }

  /**
   * Aplica `expected` só se o gateway confirmou esse mesmo status. Outra resposta é
   * inesperada: registramos no log e não mudamos nada.
   */
  private async applyConfirmed(
    payment: PaymentWithProduct,
    remote: GatewayPayment,
    expected: PaymentStatus,
    source: PaymentEventSource,
    payload: Record<string, string>,
  ): Promise<void> {
    if (remote.status !== expected || !canTransition(payment.status, expected)) {
      this.deps.logger.error(
        { paymentId: payment.id, expected, gatewayStatus: remote.status },
        "gateway respondeu um status diferente do pedido",
      );
      throw new GatewayError("bad_request");
    }
    await this.deps.payments.transition({
      id: payment.id,
      from: payment.status,
      to: expected,
      source,
      payload: { ...payload, gatewayStatus: remote.status },
    });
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
