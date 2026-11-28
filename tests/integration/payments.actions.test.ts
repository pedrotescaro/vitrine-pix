/**
 * API das ações do comprador: atualizar status (refresh) e cancelar.
 * O modo demonstração tem a própria seção no fim do arquivo.
 */
import nock from "nock";
import request from "supertest";
import { describe, expect, it } from "vitest";
import type { PaymentStatus } from "../../src/generated/prisma/enums.js";
import {
  GATEWAY_ORIGIN,
  buildTestApp,
  createStoredPayment,
  createUser,
  loginAgent,
  mockGatewayAction,
  mockGatewayGet,
  prisma,
} from "./helpers.js";

const app = buildTestApp();

async function ownedPayment(status: PaymentStatus = "PENDING") {
  const owner = await createUser();
  const payment = await createStoredPayment({ userId: owner.id, status });
  return { owner, payment, agent: await loginAgent(app, owner) };
}

async function eventsOf(paymentId: string) {
  return prisma.paymentEvent.findMany({ where: { paymentId }, orderBy: { createdAt: "asc" } });
}

describe("POST /api/v1/payments/:id/refresh", () => {
  it("exige sessão e JSON", async () => {
    const { payment, agent } = await ownedPayment();

    await request(app).post(`/api/v1/payments/${payment.id}/refresh`).send({}).expect(401);
    const res = await agent
      .post(`/api/v1/payments/${payment.id}/refresh`)
      .set("Content-Type", "text/plain")
      .send("{}");

    expect(res.status).toBe(415);
  });

  it("mesmo estado: 200 com o pagamento e nenhum evento novo", async () => {
    const { payment, agent } = await ownedPayment();
    const scope = mockGatewayGet("payments_abc", "pending");

    const res = await agent.post(`/api/v1/payments/${payment.id}/refresh`).send({});

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: payment.id, status: "PENDING" });
    expect(scope.isDone()).toBe(true);
    expect(await eventsOf(payment.id)).toHaveLength(1);
  });

  it("novo estado permitido: aplica e registra um evento POLL", async () => {
    const { payment, agent } = await ownedPayment();
    mockGatewayGet("payments_abc", "approved");

    const res = await agent.post(`/api/v1/payments/${payment.id}/refresh`).send({});

    expect(res.body).toMatchObject({ status: "APPROVED", isSettled: true });
    expect((await eventsOf(payment.id)).at(-1)).toMatchObject({
      fromStatus: "PENDING",
      toStatus: "APPROVED",
      source: "POLL",
    });
  });

  it("estado impossível informado pelo provedor: 409 sem mudança", async () => {
    const { payment, agent } = await ownedPayment("EXPIRED");
    mockGatewayGet("payments_abc", "approved");

    const res = await agent.post(`/api/v1/payments/${payment.id}/refresh`).send({});

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("invalid_status_transition");
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe(
      "EXPIRED",
    );
  });

  it("segunda consulta em menos de dez segundos: 429", async () => {
    const { payment, agent } = await ownedPayment();
    mockGatewayGet("payments_abc", "pending");

    await agent.post(`/api/v1/payments/${payment.id}/refresh`).send({}).expect(200);
    const res = await agent.post(`/api/v1/payments/${payment.id}/refresh`).send({});

    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe("rate_limited");
  });

  it("falha do provedor: erro padronizado e pagamento intacto", async () => {
    const { payment, agent } = await ownedPayment();
    // 3 tentativas: a primeira e os dois retries do adapter.
    nock(GATEWAY_ORIGIN)
      .get("/api/v1/payments/payments_abc")
      .times(3)
      .reply(503, { error: "sandbox_unavailable" });

    const res = await agent.post(`/api/v1/payments/${payment.id}/refresh`).send({});

    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe("gateway_unavailable");
    expect(JSON.stringify(res.body)).not.toMatch(/sandbox_unavailable|token/);
    expect(await eventsOf(payment.id)).toHaveLength(1);
  });

  it("outra conta, legado e inexistente recebem o mesmo 404 sem chamar o gateway", async () => {
    const { payment } = await ownedPayment();
    const legacy = await createStoredPayment({ userId: null });
    const stranger = await loginAgent(app);

    for (const id of [payment.id, legacy.id, "8ebd9bc0-ab20-4dc1-a5bb-4e64659eaccf"]) {
      const res = await stranger.post(`/api/v1/payments/${id}/refresh`).send({});
      expect(res.status).toBe(404);
      expect(res.body.error).toEqual({
        code: "payment_not_found",
        message: "Pagamento não encontrado.",
        details: [],
      });
    }
  });

  it("id malformado: 400", async () => {
    const agent = await loginAgent(app);

    const res = await agent.post("/api/v1/payments/abc/refresh").send({});

    expect(res.status).toBe(400);
  });
});

describe("POST /api/v1/payments/:id/cancel", () => {
  it("cancela o pagamento pendente do dono e registra evento MANUAL", async () => {
    const { payment, agent } = await ownedPayment();
    const scope = mockGatewayAction("payments_abc", "cancel", "cancelled");

    const res = await agent
      .post(`/api/v1/payments/${payment.id}/cancel`)
      .send({ reason: "Desisti" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: payment.id, status: "CANCELLED", isSettled: true });
    expect(scope.isDone()).toBe(true);
    expect((await eventsOf(payment.id)).at(-1)).toMatchObject({
      fromStatus: "PENDING",
      toStatus: "CANCELLED",
      source: "MANUAL",
    });
  });

  it("estado final: 409 e o gateway não é chamado", async () => {
    const { payment, agent } = await ownedPayment("APPROVED");
    const scope = mockGatewayAction("payments_abc", "cancel", "cancelled");

    const res = await agent.post(`/api/v1/payments/${payment.id}/cancel`).send({});

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("invalid_status_transition");
    expect(scope.isDone()).toBe(false);
  });

  it("cancelar duas vezes: a segunda recebe 409", async () => {
    const { payment, agent } = await ownedPayment();
    mockGatewayAction("payments_abc", "cancel", "cancelled");

    await agent.post(`/api/v1/payments/${payment.id}/cancel`).send({}).expect(200);
    const res = await agent.post(`/api/v1/payments/${payment.id}/cancel`).send({});

    expect(res.status).toBe(409);
    expect(await eventsOf(payment.id)).toHaveLength(2);
  });

  it("motivo inválido: 400", async () => {
    const { payment, agent } = await ownedPayment();

    const res = await agent
      .post(`/api/v1/payments/${payment.id}/cancel`)
      .send({ reason: "x".repeat(201) });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("validation_error");
  });

  it("outra conta e legado recebem 404 e nada muda", async () => {
    const { payment } = await ownedPayment();
    const legacy = await createStoredPayment({ userId: null });
    const stranger = await loginAgent(app);
    const scope = mockGatewayAction("payments_abc", "cancel", "cancelled");

    for (const id of [payment.id, legacy.id]) {
      await stranger.post(`/api/v1/payments/${id}/cancel`).send({}).expect(404);
    }

    expect(scope.isDone()).toBe(false);
    expect(await prisma.payment.count({ where: { status: "PENDING" } })).toBe(2);
  });

  it("corrida: o status muda entre a chamada ao gateway e a gravação → 409", async () => {
    const owner = await createUser();
    const payment = await createStoredPayment({ userId: owner.id });
    // Gateway falso: enquanto ele "responde", um webhook aprova o pagamento.
    const racingFetch: typeof fetch = async () => {
      await prisma.payment.update({ where: { id: payment.id }, data: { status: "APPROVED" } });
      return Response.json({ id: "payments_abc", status: "cancelled" });
    };
    const racingApp = buildTestApp({ fetch: racingFetch });
    const agent = await loginAgent(racingApp, owner);

    const res = await agent.post(`/api/v1/payments/${payment.id}/cancel`).send({});

    expect(res.status).toBe(409);
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe(
      "APPROVED",
    );
    expect(await eventsOf(payment.id)).toHaveLength(1);
  });
});

describe("POST /api/v1/dev/payments/:id/simulate (modo demonstração)", () => {
  const demoApp = buildTestApp({ enableSimulator: true });

  async function demoPayment(status: PaymentStatus = "PENDING") {
    const owner = await createUser();
    const payment = await createStoredPayment({ userId: owner.id, status });
    return { payment, agent: await loginAgent(demoApp, owner) };
  }

  it.each([
    ["APPROVED", "approve", "approved"],
    ["DECLINED", "decline", "declined"],
    ["EXPIRED", "expire", "expired"],
  ] as const)("%s: aplica o resultado com evento SIMULATOR", async (status, action, remote) => {
    const { payment, agent } = await demoPayment();
    const scope = mockGatewayAction("payments_abc", action, remote);

    const res = await agent.post(`/api/v1/dev/payments/${payment.id}/simulate`).send({ status });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: payment.id, status, isSettled: true });
    expect(scope.isDone()).toBe(true);
    const events = await eventsOf(payment.id);
    expect(events).toHaveLength(2);
    expect(events.at(-1)).toMatchObject({
      fromStatus: "PENDING",
      toStatus: status,
      source: "SIMULATOR",
    });
  });

  it("repetir a simulação: 409 e nenhum evento a mais", async () => {
    const { payment, agent } = await demoPayment();
    const scope = mockGatewayAction("payments_abc", "approve", "approved");

    await agent
      .post(`/api/v1/dev/payments/${payment.id}/simulate`)
      .send({ status: "APPROVED" })
      .expect(200);
    const res = await agent
      .post(`/api/v1/dev/payments/${payment.id}/simulate`)
      .send({ status: "DECLINED" });

    expect(res.status).toBe(409);
    expect(scope.isDone()).toBe(true);
    expect(await eventsOf(payment.id)).toHaveLength(2);
  });

  it("status fora da lista: 400 sem chamar o gateway", async () => {
    const { payment, agent } = await demoPayment();

    const res = await agent
      .post(`/api/v1/dev/payments/${payment.id}/simulate`)
      .send({ status: "REFUNDED" });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("validation_error");
  });

  it("exige sessão e JSON", async () => {
    const { payment, agent } = await demoPayment();

    await request(demoApp)
      .post(`/api/v1/dev/payments/${payment.id}/simulate`)
      .send({ status: "APPROVED" })
      .expect(401);
    await agent
      .post(`/api/v1/dev/payments/${payment.id}/simulate`)
      .set("Content-Type", "text/plain")
      .send("x")
      .expect(415);
  });

  it("outra conta e legado: 404 e nada muda", async () => {
    const { payment } = await demoPayment();
    const legacy = await createStoredPayment({ userId: null });
    const stranger = await loginAgent(demoApp);
    const scope = mockGatewayAction("payments_abc", "approve", "approved");

    for (const id of [payment.id, legacy.id]) {
      await stranger
        .post(`/api/v1/dev/payments/${id}/simulate`)
        .send({ status: "APPROVED" })
        .expect(404);
    }

    expect(scope.isDone()).toBe(false);
    expect(await prisma.payment.count({ where: { status: "PENDING" } })).toBe(2);
  });

  it("com a flag desligada a rota não existe", async () => {
    const owner = await createUser();
    const payment = await createStoredPayment({ userId: owner.id });
    const agent = await loginAgent(app, owner);

    const res = await agent
      .post(`/api/v1/dev/payments/${payment.id}/simulate`)
      .send({ status: "APPROVED" });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("not_found");
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe(
      "PENDING",
    );
  });
});
