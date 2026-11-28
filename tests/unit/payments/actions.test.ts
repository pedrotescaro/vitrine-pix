/**
 * Ações do comprador sobre o próprio pagamento: atualizar status (reconciliação) e cancelar.
 * Repositório e gateway falsos, sem banco e sem rede.
 */
import express from "express";
import { pino } from "pino";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { AppError } from "../../../src/errors/app-error.js";
import type { PaymentStatus } from "../../../src/generated/prisma/enums.js";
import { GatewayError } from "../../../src/gateways/gateway.errors.js";
import type { GatewayPayment, PaymentGateway } from "../../../src/gateways/payment-gateway.js";
import { createErrorHandler } from "../../../src/middlewares/error-handler.js";
import { createRefreshRateLimit } from "../../../src/middlewares/rate-limit.js";
import type {
  PaymentRepository,
  PaymentWithProduct,
} from "../../../src/modules/payments/payment.repository.js";
import { cancelPaymentSchema } from "../../../src/modules/payments/payment.schemas.js";
import { PaymentService } from "../../../src/modules/payments/payment.service.js";
import type { ProductRepository } from "../../../src/modules/products/product.repository.js";

const PAYMENT_ID = "8ebd9bc0-ab20-4dc1-a5bb-4e64659eaccf";
const OWNER = "4b7f6c0e-1d3a-4a4b-9c8d-2e1f0a9b8c7d";

function storedPayment(status: PaymentStatus, gatewayPaymentId: string | null = "payments_abc") {
  const now = new Date("2026-11-28T12:00:00.000Z");
  return {
    id: PAYMENT_ID,
    userId: OWNER,
    productId: "p",
    customerName: "Fulano",
    customerEmail: "fulano@example.test",
    amountCents: 3990,
    currency: "BRL",
    method: "pix",
    status,
    gatewayProvider: "juntosefaz",
    gatewayPaymentId,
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
}

function setup(initial: PaymentStatus | null, gatewayPaymentId: string | null = "payments_abc") {
  let current = initial === null ? null : storedPayment(initial, gatewayPaymentId);
  const payments = {
    findOwnedByIdWithProduct: vi.fn((id: string, userId: string) =>
      Promise.resolve(current && id === current.id && userId === OWNER ? current : null),
    ),
    transition: vi.fn((data: { to: PaymentStatus }) => {
      if (current) current = { ...current, status: data.to };
      return Promise.resolve(current);
    }),
  };
  const remote = (status: PaymentStatus): GatewayPayment => ({
    gatewayPaymentId: "payments_abc",
    status,
    pixCode: null,
    raw: {},
  });
  const gateway = {
    provider: "fake",
    getPayment: vi.fn<PaymentGateway["getPayment"]>(),
    cancelPayment: vi.fn<PaymentGateway["cancelPayment"]>(),
    createPayment: vi.fn<PaymentGateway["createPayment"]>(),
    refundPayment: vi.fn<PaymentGateway["refundPayment"]>(),
    simulate: vi.fn<PaymentGateway["simulate"]>(),
  };
  const service = new PaymentService({
    payments: payments as unknown as PaymentRepository,
    products: {} as ProductRepository,
    gateway,
    logger: pino({ level: "silent" }),
  });
  return { service, payments, gateway, remote };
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

describe("PaymentService.refreshPayment", () => {
  it("mesmo estado no provedor: sucesso sem evento", async () => {
    const { service, payments, gateway, remote } = setup("PENDING");
    gateway.getPayment.mockResolvedValue(remote("PENDING"));

    const result = await service.refreshPayment(PAYMENT_ID, OWNER);

    expect(result.changed).toBe(false);
    expect(result.payment.status).toBe("PENDING");
    expect(gateway.getPayment).toHaveBeenCalledWith("payments_abc");
    expect(payments.transition).not.toHaveBeenCalled();
  });

  it("novo estado permitido: aplica com origem POLL e trava no estado anterior", async () => {
    const { service, payments, gateway, remote } = setup("PENDING");
    gateway.getPayment.mockResolvedValue(remote("APPROVED"));

    const result = await service.refreshPayment(PAYMENT_ID, OWNER);

    expect(result).toMatchObject({ changed: true, payment: { status: "APPROVED" } });
    expect(payments.transition).toHaveBeenCalledOnce();
    expect(payments.transition).toHaveBeenCalledWith(
      expect.objectContaining({ id: PAYMENT_ID, from: "PENDING", to: "APPROVED", source: "POLL" }),
    );
  });

  it("estado impossível: 409 sem mudar nada", async () => {
    const { service, payments, gateway, remote } = setup("DECLINED");
    gateway.getPayment.mockResolvedValue(remote("APPROVED"));

    const error = await captureAppError(service.refreshPayment(PAYMENT_ID, OWNER));

    expect(error).toMatchObject({ status: 409, code: "invalid_status_transition" });
    expect(payments.transition).not.toHaveBeenCalled();
  });

  it("estado desconhecido ou falha do provedor: erro sanitizado, sem mudança", async () => {
    const { service, payments, gateway } = setup("PENDING");
    gateway.getPayment.mockRejectedValue(new GatewayError("unavailable"));

    const error = await captureAppError(service.refreshPayment(PAYMENT_ID, OWNER));

    expect(error).toMatchObject({ status: 502, code: "gateway_unavailable" });
    expect(error.message).toContain("Nada foi alterado");
    expect(payments.transition).not.toHaveBeenCalled();
  });

  it.each([
    ["inexistente", null, OWNER],
    ["de outra conta", "PENDING", "0c0c0c0c-0c0c-4c0c-8c0c-0c0c0c0c0c0c"],
  ] as const)("pagamento %s: 404 sem chamar o gateway", async (_case, status, userId) => {
    const { service, gateway } = setup(status);

    const error = await captureAppError(service.refreshPayment(PAYMENT_ID, userId));

    expect(error).toMatchObject({ status: 404, code: "payment_not_found" });
    expect(gateway.getPayment).not.toHaveBeenCalled();
  });

  it("sem id do gateway: 409 sem inventar identificador", async () => {
    const { service, gateway } = setup("PENDING", null);

    const error = await captureAppError(service.refreshPayment(PAYMENT_ID, OWNER));

    expect(error).toMatchObject({ status: 409, code: "payment_not_synced" });
    expect(gateway.getPayment).not.toHaveBeenCalled();
  });
});

describe("PaymentService.cancelPayment", () => {
  it("pendente: cancela no provedor e registra origem MANUAL", async () => {
    const { service, payments, gateway, remote } = setup("PENDING");
    gateway.cancelPayment.mockResolvedValue(remote("CANCELLED"));

    const payment = await service.cancelPayment(PAYMENT_ID, OWNER, "Desisti");

    expect(payment.status).toBe("CANCELLED");
    expect(gateway.cancelPayment).toHaveBeenCalledWith("payments_abc", "Desisti");
    expect(payments.transition).toHaveBeenCalledWith(
      expect.objectContaining({ from: "PENDING", to: "CANCELLED", source: "MANUAL" }),
    );
  });

  it.each(["APPROVED", "CANCELLED", "EXPIRED", "FAILED"] as const)(
    "%s: 409 antes de chamar o provedor",
    async (status) => {
      const { service, payments, gateway } = setup(status);

      const error = await captureAppError(service.cancelPayment(PAYMENT_ID, OWNER));

      expect(error).toMatchObject({ status: 409, code: "invalid_status_transition" });
      expect(gateway.cancelPayment).not.toHaveBeenCalled();
      expect(payments.transition).not.toHaveBeenCalled();
    },
  );

  it("provedor responde outro estado: erro interno, sem transição", async () => {
    const { service, payments, gateway, remote } = setup("PENDING");
    gateway.cancelPayment.mockResolvedValue(remote("APPROVED"));

    const error = await captureAppError(service.cancelPayment(PAYMENT_ID, OWNER));

    expect(error.status).toBe(500);
    expect(payments.transition).not.toHaveBeenCalled();
  });

  it("falha do provedor mantém o pagamento pendente", async () => {
    const { service, payments, gateway } = setup("PENDING");
    gateway.cancelPayment.mockRejectedValue(new GatewayError("timeout"));

    const error = await captureAppError(service.cancelPayment(PAYMENT_ID, OWNER));

    expect(error).toMatchObject({ status: 504, code: "gateway_timeout" });
    expect(payments.transition).not.toHaveBeenCalled();
  });
});

describe("cancelPaymentSchema", () => {
  it("motivo é opcional e aparado", () => {
    expect(cancelPaymentSchema.parse({})).toEqual({});
    expect(cancelPaymentSchema.parse({ reason: "  Desisti  " })).toEqual({ reason: "Desisti" });
  });

  it.each([
    ["vazio", "   "],
    ["longo", "x".repeat(201)],
    ["não texto", 12],
  ])("recusa motivo %s", (_case, reason) => {
    expect(cancelPaymentSchema.safeParse({ reason }).success).toBe(false);
  });
});

describe("createRefreshRateLimit", () => {
  function limitedApp() {
    const app = express();
    app.use((req, res, next) => {
      res.locals.currentUser = {
        id: req.get("x-user") ?? OWNER,
        name: "Pessoa",
        email: "p@example.test",
        createdAt: new Date().toISOString(),
      } as never;
      next();
    });
    app.post(
      "/payments/:id/refresh",
      createRefreshRateLimit({ windowMs: 10_000, limit: 1 }),
      (req, res) => {
        res.status(req.params.id === "nao-existe" ? 404 : 200).json({ ok: true });
      },
    );
    app.use(createErrorHandler(pino({ level: "silent" })));
    return app;
  }

  it("uma verificação por pagamento e conta a cada dez segundos", async () => {
    const app = limitedApp();

    await request(app).post("/payments/a/refresh").expect(200);
    const blocked = await request(app).post("/payments/a/refresh");

    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("rate_limited");
  });

  it("outro pagamento ou outra conta têm a própria cota", async () => {
    const app = limitedApp();

    await request(app).post("/payments/a/refresh").expect(200);
    await request(app).post("/payments/b/refresh").expect(200);
    await request(app).post("/payments/a/refresh").set("x-user", "outra-conta").expect(200);
  });

  it("404 não consome a cota", async () => {
    const app = limitedApp();

    await request(app).post("/payments/nao-existe/refresh").expect(404);
    await request(app).post("/payments/nao-existe/refresh").expect(404);
  });
});
