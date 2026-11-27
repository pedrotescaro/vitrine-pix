import nock from "nock";
import request from "supertest";
import { describe, expect, it } from "vitest";
import {
  buildTestApp,
  createProduct,
  GATEWAY_ORIGIN,
  gatewayCreatedResponse,
  hangingFetch,
  prisma,
} from "./helpers.js";

const app = buildTestApp();
const customer = { customerName: "Fulano de Tal", customerEmail: "Fulano@Exemplo.com" };

/**
 * Intercepta o POST de criação no gateway falso e guarda o corpo recebido.
 * A resposta é um objeto fixo: o nock 15 trava com resposta em função + fetch nativo.
 */
function mockGatewayCreate(status = "pending") {
  const captured: { body?: Record<string, unknown> } = {};
  const scope = nock(GATEWAY_ORIGIN)
    .post("/api/v1/payments", (body: Record<string, unknown>) => {
      captured.body = body;
      return true;
    })
    .reply(201, gatewayCreatedResponse("reference-qualquer", status));
  return { scope, captured };
}

describe("POST /api/v1/payments", () => {
  it("cria o pagamento, chama o gateway e grava o evento de criação", async () => {
    const product = await createProduct({ priceCents: 3990 });
    const { scope, captured } = mockGatewayCreate();

    const res = await request(app)
      .post("/api/v1/payments")
      .send({ productId: product.id, ...customer });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      status: "PENDING",
      amountCents: 3990,
      currency: "BRL",
      method: "pix",
      pixCode: "SIMULATED_PIX_NOT_PAYABLE_payments_4fcb128a6ea54d97",
      isSettled: false,
      product: { slug: product.slug, title: product.title },
    });
    expect(res.body).not.toHaveProperty("customerEmail");
    expect(scope.isDone()).toBe(true);

    // O reference enviado ao gateway é o id do nosso pagamento.
    expect(captured.body?.reference).toBe(res.body.id);
    expect(captured.body?.amount).toBe(39.9);

    const saved = await prisma.payment.findUniqueOrThrow({
      where: { id: res.body.id as string },
      include: { events: true },
    });
    expect(saved).toMatchObject({
      status: "PENDING",
      gatewayPaymentId: "payments_4fcb128a6ea54d97",
      customerEmail: "fulano@exemplo.com",
    });
    expect(saved.events).toHaveLength(1);
    expect(saved.events[0]).toMatchObject({ fromStatus: null, toStatus: "PENDING", source: "API" });
  });

  it("ignora valor enviado pelo cliente: cobra o preço do produto", async () => {
    const product = await createProduct({ priceCents: 9700 });
    const { captured } = mockGatewayCreate();

    const res = await request(app)
      .post("/api/v1/payments")
      .send({ productId: product.id, ...customer, amountCents: 1, amount: 0.01 });

    expect(res.status).toBe(201);
    expect(res.body.amountCents).toBe(9700);
    expect(captured.body?.amount).toBe(97);
  });

  it("gateway responde 401: devolve 502 e o pagamento fica FAILED", async () => {
    const product = await createProduct();
    nock(GATEWAY_ORIGIN).post("/api/v1/payments").reply(401, { error: "invalid_token" });

    const res = await request(app)
      .post("/api/v1/payments")
      .send({ productId: product.id, ...customer });

    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe("gateway_unavailable");
    const paymentId = (res.body.error.details as { paymentId: string }[])[0]?.paymentId;
    expect(paymentId).toBeDefined();

    const saved = await prisma.payment.findUniqueOrThrow({
      where: { id: paymentId },
      include: { events: { orderBy: { createdAt: "asc" } } },
    });
    expect(saved.status).toBe("FAILED");
    expect(saved.failureReason).toBe("gateway_unavailable");
    expect(saved.events.map((event) => [event.fromStatus, event.toStatus])).toEqual([
      [null, "PENDING"],
      ["PENDING", "FAILED"],
    ]);
  });

  it("gateway não responde a tempo: devolve 504 e o pagamento fica FAILED", async () => {
    const product = await createProduct();
    // Gateway que nunca responde; o app de teste tem timeout de 200 ms.
    const slowApp = buildTestApp({ fetch: hangingFetch });

    const res = await request(slowApp)
      .post("/api/v1/payments")
      .send({ productId: product.id, ...customer });

    expect(res.status).toBe(504);
    expect(res.body.error.code).toBe("gateway_timeout");

    const saved = await prisma.payment.findFirstOrThrow({ where: { productId: product.id } });
    expect(saved.status).toBe("FAILED");
    expect(saved.failureReason).toBe("gateway_timeout");
  });

  it("produto inativo: 404 e nenhum pagamento criado", async () => {
    const product = await createProduct({ active: false });
    const gateway = nock(GATEWAY_ORIGIN).post("/api/v1/payments").reply(201, {});

    const res = await request(app)
      .post("/api/v1/payments")
      .send({ productId: product.id, ...customer });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("product_not_found");
    expect(await prisma.payment.count()).toBe(0);
    expect(gateway.isDone()).toBe(false);
  });

  it("e-mail inválido: 400 validation_error com os campos", async () => {
    const product = await createProduct();

    const res = await request(app)
      .post("/api/v1/payments")
      .send({ productId: product.id, customerName: "Fulano", customerEmail: "nao-e-email" });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("validation_error");
    expect(res.body.error.details).toEqual([expect.objectContaining({ field: "customerEmail" })]);
    expect(await prisma.payment.count()).toBe(0);
  });

  it("gateway já devolve approved: pagamento APPROVED com dois eventos", async () => {
    const product = await createProduct();
    mockGatewayCreate("approved");

    const res = await request(app)
      .post("/api/v1/payments")
      .send({ productId: product.id, ...customer });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ status: "APPROVED", isSettled: true });

    const events = await prisma.paymentEvent.findMany({
      where: { paymentId: res.body.id as string },
      orderBy: { createdAt: "asc" },
    });
    expect(events.map((event) => [event.fromStatus, event.toStatus, event.source])).toEqual([
      [null, "PENDING", "API"],
      ["PENDING", "APPROVED", "API"],
    ]);
  });
});
