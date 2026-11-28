import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildTestApp, createProduct, prisma } from "./helpers.js";

const app = buildTestApp();

async function createPayment(status: "PENDING" | "APPROVED" | "FAILED") {
  const product = await createProduct({ title: "E-book Teste" });
  return prisma.payment.create({
    data: {
      productId: product.id,
      customerName: "Fulano de Tal",
      customerEmail: "fulano@exemplo.com",
      amountCents: product.priceCents,
      status,
      gatewayPaymentId: "payments_abc",
      pixCode: "SIMULATED_PIX_NOT_PAYABLE_payments_abc",
    },
    include: { product: true },
  });
}

describe("GET /api/v1/payments/:id", () => {
  it("devolve o pagamento no formato do contrato, sem e-mail do comprador", async () => {
    const payment = await createPayment("PENDING");

    const res = await request(app).get(`/api/v1/payments/${payment.id}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: payment.id,
      status: "PENDING",
      amountCents: payment.amountCents,
      currency: "BRL",
      method: "pix",
      pixCode: "SIMULATED_PIX_NOT_PAYABLE_payments_abc",
      failureReason: null,
      product: { slug: payment.product.slug, title: "E-book Teste", imageUrl: null },
      isSettled: false,
      createdAt: payment.createdAt.toISOString(),
      updatedAt: payment.updatedAt.toISOString(),
    });
    expect(JSON.stringify(res.body)).not.toContain("fulano@exemplo.com");
  });

  it.each([
    ["PENDING", false],
    ["APPROVED", true],
    ["FAILED", true],
  ] as const)("status %s → isSettled %s", async (status, expected) => {
    const payment = await createPayment(status);

    const res = await request(app).get(`/api/v1/payments/${payment.id}`);

    expect(res.body.isSettled).toBe(expected);
  });

  it("pagamento inexistente: 404 payment_not_found", async () => {
    const res = await request(app).get("/api/v1/payments/3f1c2a9e-7b4d-4c1e-9a2f-1d2e3f4a5b6c");

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("payment_not_found");
  });

  it("id que não é uuid: 400 validation_error", async () => {
    const res = await request(app).get("/api/v1/payments/123");

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("validation_error");
  });
});
