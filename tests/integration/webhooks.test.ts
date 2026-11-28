/**
 * POST /api/v1/webhooks/juntosefaz: assinatura, idempotência, auditoria e transições.
 * Segredo fictício, banco de teste e nenhuma chamada ao gateway.
 */
import { randomUUID } from "node:crypto";
import nock from "nock";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildTestApp, createStoredPayment, createUser, prisma, signWebhook } from "./helpers.js";

const app = buildTestApp();
const PATH = "/api/v1/webhooks/juntosefaz";

function send(body: string, signature: string | null = signWebhook(body)) {
  const req = request(app).post(PATH).set("Content-Type", "application/json");
  if (signature !== null) req.set("x-signature", signature);
  return req.send(body);
}

const payload = (reference: string, status: string, eventId?: string) =>
  JSON.stringify({ ...(eventId && { eventId }), reference, status });

async function paymentState(id: string) {
  const payment = await prisma.payment.findUniqueOrThrow({ where: { id } });
  const events = await prisma.paymentEvent.findMany({
    where: { paymentId: id },
    orderBy: { createdAt: "asc" },
  });
  return { status: payment.status, events };
}

describe("assinatura", () => {
  it("aplica a notificação autêntica e grava evento e entrega", async () => {
    const owner = await createUser();
    const payment = await createStoredPayment({ userId: owner.id });
    const body = payload(payment.id, "approved", "evt_ok");

    const res = await send(body);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ received: true, status: "processed" });
    const state = await paymentState(payment.id);
    expect(state.status).toBe("APPROVED");
    expect(state.events.at(-1)).toMatchObject({
      fromStatus: "PENDING",
      toStatus: "APPROVED",
      source: "WEBHOOK",
    });
    const deliveries = await prisma.webhookDelivery.findMany();
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]).toMatchObject({
      eventId: "evt_ok",
      paymentId: payment.id,
      signatureValid: true,
      status: "PROCESSED",
    });
    expect(deliveries[0]!.processedAt.getTime()).toBeGreaterThanOrEqual(
      deliveries[0]!.receivedAt.getTime(),
    );
  });

  it.each([
    ["ausente", null],
    ["malformada", "abc"],
    ["de outro segredo", signWebhook("x", "outro-segredo-ficticio")],
  ])("assinatura %s recebe 401 genérico e não muda nada", async (_case, signature) => {
    const payment = await createStoredPayment();
    const body = payload(payment.id, "approved", "evt_falso");

    const res = await send(body, signature === "abc" ? "abc" : signature);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("invalid_webhook_signature");
    expect(res.body.error.details).toEqual([]);
    expect(JSON.stringify(res.body)).not.toMatch(/esperad|expected|hmac|[0-9a-f]{64}/i);
    expect((await paymentState(payment.id)).status).toBe("PENDING");
    const [delivery] = await prisma.webhookDelivery.findMany();
    expect(delivery).toMatchObject({ signatureValid: false, status: "REJECTED", paymentId: null });
    // Corpo não confiável: a chave é a impressão dos bytes, não o eventId do corpo.
    expect(delivery!.eventId).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it("assinatura de outro corpo (um byte alterado) é recusada", async () => {
    const payment = await createStoredPayment();
    const body = payload(payment.id, "approved");

    const res = await send(body, signWebhook(body.replace("approved", "declined")));

    expect(res.status).toBe(401);
  });

  it("uma assinatura inválida anterior não consome a chave do evento", async () => {
    const payment = await createStoredPayment();
    const body = payload(payment.id, "approved", "evt_disputado");

    await send(body, signWebhook(body, "segredo-errado-ficticio")).expect(401);
    const res = await send(body);

    expect(res.body.status).toBe("processed");
    expect((await paymentState(payment.id)).status).toBe("APPROVED");
  });

  it("não guarda assinatura, segredo nem corpo bruto", async () => {
    const payment = await createStoredPayment();
    const body = payload(payment.id, "approved", "evt_privado");
    const signature = signWebhook(body);

    await send(body, signature).expect(200);

    const rows = JSON.stringify([
      await prisma.webhookDelivery.findMany(),
      await prisma.paymentEvent.findMany(),
    ]);
    expect(rows).not.toContain(signature);
    expect(rows).not.toContain("segredo-ficticio");
    expect(rows).not.toContain(body);
  });
});

describe("validação do corpo", () => {
  it("exige application/json", async () => {
    const res = await request(app)
      .post(PATH)
      .set("Content-Type", "text/plain")
      .set("x-signature", signWebhook("{}"))
      .send("{}");

    expect(res.status).toBe(415);
  });

  it("recusa corpo acima de 32 KB com 413", async () => {
    const body = JSON.stringify({ padding: "x".repeat(33 * 1024) });

    const res = await send(body);

    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe("payload_too_large");
  });

  it.each([
    ["JSON inválido", "{"],
    ["status desconhecido", JSON.stringify({ reference: randomUUID(), status: "captured" })],
    ["reference que não é UUID", JSON.stringify({ reference: "abc", status: "approved" })],
  ])("%s assinado recebe 400 e fica registrado como rejeitado", async (_case, body) => {
    const res = await send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("validation_error");
    const [delivery] = await prisma.webhookDelivery.findMany();
    expect(delivery).toMatchObject({ signatureValid: true, status: "REJECTED", paymentId: null });
  });
});

describe("referência e transições", () => {
  it("referência desconhecida responde 200 rejeitado sem criar pagamento", async () => {
    const res = await send(payload(randomUUID(), "approved", "evt_desconhecido"));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ received: true, status: "rejected" });
    expect(await prisma.payment.count()).toBe(0);
    expect(await prisma.webhookDelivery.findFirst()).toMatchObject({
      status: "REJECTED",
      paymentId: null,
      signatureValid: true,
    });
  });

  it("transição impossível responde 200, fica auditada e preserva o pagamento", async () => {
    const payment = await createStoredPayment({ status: "DECLINED" });

    const res = await send(payload(payment.id, "approved", "evt_tarde"));

    expect(res.body).toEqual({ received: true, status: "ignored_invalid_transition" });
    const state = await paymentState(payment.id);
    expect(state.status).toBe("DECLINED");
    expect(state.events).toHaveLength(1);
    expect(await prisma.webhookDelivery.findFirst()).toMatchObject({
      status: "IGNORED_INVALID_TRANSITION",
      paymentId: payment.id,
    });
  });

  it("mesmo status já salvo também é ignorado sem evento novo", async () => {
    const payment = await createStoredPayment();

    const res = await send(payload(payment.id, "pending", "evt_igual"));

    expect(res.body.status).toBe("ignored_invalid_transition");
    expect((await paymentState(payment.id)).events).toHaveLength(1);
  });

  it("aplica em pagamento legado sem dono", async () => {
    const payment = await createStoredPayment({ userId: null });

    const res = await send(payload(payment.id, "expired", "evt_legado"));

    expect(res.body.status).toBe("processed");
    expect((await paymentState(payment.id)).status).toBe("EXPIRED");
  });

  it("aceita reembolso de um pagamento aprovado", async () => {
    const payment = await createStoredPayment({ status: "APPROVED" });

    const res = await send(payload(payment.id, "refunded", "evt_reembolso"));

    expect(res.body.status).toBe("processed");
    expect((await paymentState(payment.id)).status).toBe("REFUNDED");
  });
});

describe("idempotência", () => {
  it("dez envios do mesmo evento produzem uma transição, um evento e dez entregas", async () => {
    const payment = await createStoredPayment();
    const body = payload(payment.id, "approved", "evt_repetido");

    const statuses: string[] = [];
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const res = await send(body).expect(200);
      statuses.push(res.body.status as string);
    }

    expect(statuses[0]).toBe("processed");
    expect(statuses.slice(1)).toEqual(Array(9).fill("ignored_duplicate"));
    const state = await paymentState(payment.id);
    expect(state.events.filter((event) => event.source === "WEBHOOK")).toHaveLength(1);
    const deliveries = await prisma.webhookDelivery.groupBy({
      by: ["status"],
      _count: true,
    });
    expect(Object.fromEntries(deliveries.map((row) => [row.status, row._count]))).toEqual({
      PROCESSED: 1,
      IGNORED_DUPLICATE: 9,
    });
  });

  it("sem eventId, o mesmo corpo é reconhecido pela impressão dos bytes", async () => {
    const payment = await createStoredPayment();
    const body = payload(payment.id, "approved");

    await send(body).expect(200);
    const res = await send(body);

    expect(res.body.status).toBe("ignored_duplicate");
    const [first] = await prisma.webhookDelivery.findMany({ orderBy: { receivedAt: "asc" } });
    expect(first!.eventId).toMatch(/^sha256:/);
  });

  it("duas cópias simultâneas não duplicam a transição", async () => {
    const payment = await createStoredPayment();
    const body = payload(payment.id, "approved", "evt_concorrente");

    const results = await Promise.all([send(body), send(body), send(body)]);

    expect(results.map((res) => res.status)).toEqual([200, 200, 200]);
    expect(results.map((res) => res.body.status as string).sort()).toEqual([
      "ignored_duplicate",
      "ignored_duplicate",
      "processed",
    ]);
    expect(await prisma.webhookDelivery.count()).toBe(3);
    const state = await paymentState(payment.id);
    expect(state.status).toBe("APPROVED");
    expect(state.events.filter((event) => event.source === "WEBHOOK")).toHaveLength(1);
  });
});

describe("desempenho e isolamento", () => {
  it("responde em menos de um segundo sem chamar o gateway", async () => {
    const payment = await createStoredPayment();
    const scope = nock("https://gateway.test").get(/.*/).reply(500).post(/.*/).reply(500);

    const started = performance.now();
    await send(payload(payment.id, "approved", "evt_rapido")).expect(200);
    await send(payload(payment.id, "approved", "evt_rapido")).expect(200);

    expect(performance.now() - started).toBeLessThan(1000);
    expect(scope.isDone()).toBe(false);
  });

  it("não depende de sessão nem de token CSRF", async () => {
    const payment = await createStoredPayment();

    const res = await send(payload(payment.id, "approved", "evt_sem_sessao"));

    expect(res.status).toBe(200);
    expect(res.headers["set-cookie"]).toBeUndefined();
  });
});
