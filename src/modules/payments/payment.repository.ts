/**
 * Acesso a dados de pagamentos. Único arquivo do módulo que fala com o Prisma.
 *
 * Regra de ouro: mudança de status e registro na linha do tempo (PaymentEvent) andam
 * JUNTOS, na mesma transação. Ou os dois são gravados, ou nenhum. Assim o histórico
 * nunca fica diferente do status atual (constituição, princípio I).
 */
import type {
  Payment,
  PaymentEvent,
  PaymentEventSource,
  Prisma,
  Product,
} from "../../generated/prisma/client.js";
import type { PaymentStatus } from "../../generated/prisma/enums.js";
import { errors } from "../../errors/app-error.js";
import type { PrismaClient } from "../../lib/prisma.js";

export type PublicPaymentEvent = Pick<
  PaymentEvent,
  "fromStatus" | "toStatus" | "source" | "createdAt"
>;
export type PaymentWithProduct = Payment & {
  product: Product;
  events: PublicPaymentEvent[];
};

export interface PaymentHistoryRow {
  id: string;
  status: PaymentStatus;
  amountCents: number;
  currency: string;
  createdAt: Date;
  product: Pick<Product, "slug" | "title" | "imageUrl">;
}

export interface NewPaymentData {
  userId: string;
  productId: string;
  customerName: string;
  customerEmail: string;
  amountCents: number;
  currency: string;
  method: string;
  gatewayProvider: string;
}

/** Campos do gateway que podem ser gravados junto com uma mudança de status. */
export interface GatewayFields {
  gatewayPaymentId?: string;
  pixCode?: string | null;
  failureReason?: string;
}

export interface TransitionData {
  id: string;
  from: PaymentStatus;
  to: PaymentStatus;
  source: PaymentEventSource;
  /** Contexto do evento. Nunca token, cabeçalhos ou e-mail. */
  payload?: Prisma.InputJsonObject;
  fields?: GatewayFields;
}

export class PaymentRepository {
  constructor(private readonly prisma: PrismaClient) {}

  /** Cria o pagamento PENDING e o evento de criação (null → PENDING) numa transação. */
  createWithInitialEvent(data: NewPaymentData): Promise<Payment> {
    return this.prisma.payment.create({
      data: {
        ...data,
        status: "PENDING",
        // Escrita aninhada: o Prisma grava pagamento e evento numa única transação.
        events: { create: { fromStatus: null, toStatus: "PENDING", source: "API" } },
      },
    });
  }

  /** Grava dados do gateway sem mudar o status (ex.: criação que volta `pending`). */
  saveGatewayFields(id: string, fields: GatewayFields): Promise<Payment> {
    return this.prisma.payment.update({ where: { id }, data: fields });
  }

  /**
   * Muda o status e grava o evento na mesma transação.
   *
   * O `where: { id, status: from }` é uma trava otimista: se outro processo mudou o
   * status nesse meio-tempo (ex.: um webhook), nenhuma linha é atualizada e
   * respondemos 409 em vez de sobrescrever a mudança dele.
   */
  transition({ id, from, to, source, payload, fields }: TransitionData): Promise<Payment> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.payment.updateMany({
        where: { id, status: from },
        data: { status: to, ...fields },
      });
      if (count === 0) {
        throw errors.conflict(
          "invalid_status_transition",
          "O status do pagamento mudou durante a operação. Atualize a página.",
          [{ from, to }],
        );
      }
      await tx.paymentEvent.create({
        data: {
          paymentId: id,
          fromStatus: from,
          toStatus: to,
          source,
          ...(payload && { payload }),
        },
      });
      return tx.payment.findUniqueOrThrow({ where: { id } });
    });
  }

  findOwnedByIdWithProduct(id: string, userId: string): Promise<PaymentWithProduct | null> {
    return this.prisma.payment.findUnique({
      where: { id, userId },
      include: {
        product: true,
        events: {
          select: { fromStatus: true, toStatus: true, source: true, createdAt: true },
          orderBy: [
            { createdAt: "asc" },
            { fromStatus: { sort: "asc", nulls: "first" } },
            { id: "asc" },
          ],
        },
      },
    });
  }

  async listOwned(
    userId: string,
    page: number,
    pageSize: number,
  ): Promise<{ items: PaymentHistoryRow[]; total: number }> {
    const where = { userId };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.payment.findMany({
        where,
        select: {
          id: true,
          status: true,
          amountCents: true,
          currency: true,
          createdAt: true,
          product: { select: { slug: true, title: true, imageUrl: true } },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.payment.count({ where }),
    ]);
    return { items, total };
  }
}
