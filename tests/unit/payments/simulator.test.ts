/**
 * Modo demonstração: simular aprovação, recusa ou expiração de um pagamento pendente.
 * Repositório e gateway falsos, sem banco e sem rede.
 */
import { pino } from "pino";
import { describe, expect, it, vi } from "vitest";
import { parseEnv } from "../../../src/config/env.js";
import { AppError } from "../../../src/errors/app-error.js";
import type { PaymentStatus } from "../../../src/generated/prisma/enums.js";
import { GatewayError } from "../../../src/gateways/gateway.errors.js";
import type { PaymentGateway } from "../../../src/gateways/payment-gateway.js";
import type {
  PaymentRepository,
  PaymentWithProduct,
} from "../../../src/modules/payments/payment.repository.js";
import { simulatePaymentSchema } from "../../../src/modules/payments/payment.schemas.js";
import { PaymentService } from "../../../src/modules/payments/payment.service.js";
import type { ProductRepository } from "../../../src/modules/products/product.repository.js";

const ID = "8ebd9bc0-ab20-4dc1-a5bb-4e64659eaccf";
const OWNER = "4b7f6c0e-1d3a-4a4b-9c8d-2e1f0a9b8c7d";

function setup(status: PaymentStatus) {
  const now = new Date();
  let current = {
    id: ID,
    userId: OWNER,
    productId: "p",
    customerName: "Fulano",
    customerEmail: "fulano@example.test",
    amountCents: 3990,
    currency: "BRL",
    method: "pix",
    status,
    gatewayProvider: "juntosefaz",
    gatewayPaymentId: "payments_abc",
    pixCode: null,
    failureReason: null,
    createdAt: now,
    updatedAt: now,
    product: {
      id: "p",
      slug: "ebook",
      title: "E-book",
      description: "",
      priceCents: 3990,
      imageUrl: null,
      active: true,
      createdAt: now,
    },
    events: [],
  } satisfies PaymentWithProduct;
  const payments = {
    findOwnedByIdWithProduct: vi.fn((_id: string, userId: string) =>
      Promise.resolve(userId === OWNER ? current : null),
    ),
    transition: vi.fn((data: { to: PaymentStatus }) => {
      current = { ...current, status: data.to };
      return Promise.resolve(current);
    }),
  };
  const gateway = { provider: "fake", simulate: vi.fn<PaymentGateway["simulate"]>() };
  const service = new PaymentService({
    payments: payments as unknown as PaymentRepository,
    products: {} as ProductRepository,
    gateway: gateway as unknown as PaymentGateway,
    logger: pino({ level: "silent" }),
  });
  return { service, payments, gateway };
}

async function captureAppError(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    return error as AppError;
  }
  throw new Error("era esperado um erro");
}

describe("simulatePaymentSchema", () => {
  it.each(["APPROVED", "DECLINED", "EXPIRED"])("aceita %s", (status) => {
    expect(simulatePaymentSchema.parse({ status })).toEqual({ status });
  });

  it.each(["PENDING", "FAILED", "CANCELLED", "REFUNDED", "approved", "", undefined])(
    "recusa %s",
    (status) => {
      expect(simulatePaymentSchema.safeParse({ status }).success).toBe(false);
    },
  );
});

describe("PaymentService.simulatePayment", () => {
  it.each(["APPROVED", "DECLINED", "EXPIRED"] as const)(
    "pendente → %s com evento SIMULATOR",
    async (outcome) => {
      const { service, payments, gateway } = setup("PENDING");
      gateway.simulate.mockResolvedValue({
        gatewayPaymentId: "payments_abc",
        status: outcome,
        pixCode: null,
        raw: {},
      });

      const payment = await service.simulatePayment(ID, OWNER, outcome);

      expect(payment.status).toBe(outcome);
      expect(gateway.simulate).toHaveBeenCalledWith("payments_abc", outcome);
      expect(payments.transition).toHaveBeenCalledWith(
        expect.objectContaining({ from: "PENDING", to: outcome, source: "SIMULATOR" }),
      );
    },
  );

  it("estado final: 409 sem chamar o gateway", async () => {
    const { service, gateway } = setup("APPROVED");

    const error = await captureAppError(service.simulatePayment(ID, OWNER, "DECLINED"));

    expect(error).toMatchObject({ status: 409, code: "invalid_status_transition" });
    expect(gateway.simulate).not.toHaveBeenCalled();
  });

  it("retorno desconhecido do gateway não muda nada", async () => {
    const { service, payments, gateway } = setup("PENDING");
    gateway.simulate.mockRejectedValue(new GatewayError("bad_request"));

    const error = await captureAppError(service.simulatePayment(ID, OWNER, "APPROVED"));

    expect(error.status).toBe(500);
    expect(payments.transition).not.toHaveBeenCalled();
  });

  it("gateway indisponível: 502 com aviso de que nada mudou", async () => {
    const { service, payments, gateway } = setup("PENDING");
    gateway.simulate.mockRejectedValue(new GatewayError("unavailable"));

    const error = await captureAppError(service.simulatePayment(ID, OWNER, "EXPIRED"));

    expect(error).toMatchObject({ status: 502, code: "gateway_unavailable" });
    expect(error.message).toContain("Nada foi alterado");
    expect(payments.transition).not.toHaveBeenCalled();
  });

  it("outra conta: 404", async () => {
    const { service, gateway } = setup("PENDING");

    const error = await captureAppError(
      service.simulatePayment(ID, "0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c", "APPROVED"),
    );

    expect(error.status).toBe(404);
    expect(gateway.simulate).not.toHaveBeenCalled();
  });
});

describe("ENABLE_SIMULATOR", () => {
  const base = {
    DATABASE_URL: "postgresql://app:ficticia@localhost:5432/app",
    SESSION_SECRET: "s".repeat(32),
    WEBHOOK_SECRET: "w".repeat(32),
  };

  it("fica desligado por padrão", () => {
    expect(parseEnv(base).ENABLE_SIMULATOR).toBe(false);
  });

  it.each([
    ["true", true],
    ["false", false],
  ])("lê %s como %s", (value, expected) => {
    expect(parseEnv({ ...base, ENABLE_SIMULATOR: value }).ENABLE_SIMULATOR).toBe(expected);
  });
});
