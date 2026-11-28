/**
 * Contrato do gateway usado pela feature 003: consulta, cancelamento e simulação.
 * Tudo contra um gateway falso (nock); nenhuma chamada sai da máquina.
 */
import nock from "nock";
import { pino } from "pino";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { GatewayError } from "../../../src/gateways/gateway.errors.js";
import { JuntosSeFazGateway } from "../../../src/gateways/juntosefaz.gateway.js";

const ORIGIN = "https://gateway.test";
const TOKEN = "tok_ficticio_do_teste";

function buildGateway() {
  return new JuntosSeFazGateway({
    baseUrl: `${ORIGIN}/api/v1`,
    token: TOKEN,
    timeoutMs: 1000,
    retryDelaysMs: [1, 1],
    logger: pino({ level: "silent" }),
  });
}

async function captureError(promise: Promise<unknown>): Promise<GatewayError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(GatewayError);
    return error as GatewayError;
  }
  throw new Error("era esperado um erro");
}

beforeAll(() => nock.disableNetConnect());
afterEach(() => nock.cleanAll());
afterAll(() => nock.enableNetConnect());

describe("PaymentGateway.simulate", () => {
  it.each([
    ["APPROVED", "approve", "approved"],
    ["DECLINED", "decline", "declined"],
    ["EXPIRED", "expire", "expired"],
  ] as const)("%s chama /%s e devolve o status traduzido", async (outcome, action, status) => {
    let sentBody: unknown;
    const scope = nock(ORIGIN, { reqheaders: { authorization: `Bearer ${TOKEN}` } })
      .post(`/api/v1/payments/payments_abc/${action}`, (body) => {
        sentBody = body;
        return true;
      })
      .reply(200, { id: "payments_abc", status, environment: "staging", simulated: true });

    const result = await buildGateway().simulate("payments_abc", outcome);

    expect(result).toMatchObject({ gatewayPaymentId: "payments_abc", status: outcome });
    expect(sentBody).toEqual({});
    expect(scope.isDone()).toBe(true);
  });

  it("estado que não existe no nosso modelo é recusado", async () => {
    nock(ORIGIN)
      .post("/api/v1/payments/payments_abc/approve")
      .reply(200, { id: "payments_abc", status: "confirmed" });

    const error = await captureError(buildGateway().simulate("payments_abc", "APPROVED"));

    expect(error.kind).toBe("bad_request");
    expect(error.status).toBe(500);
  });

  it("codifica o id na URL", async () => {
    const scope = nock(ORIGIN)
      .post("/api/v1/payments/..%2Fbalance/expire")
      .reply(200, { id: "x", status: "expired" });

    await buildGateway().simulate("../balance", "EXPIRED");

    expect(scope.isDone()).toBe(true);
  });
});

describe("PaymentGateway: consulta e cancelamento", () => {
  it("getPayment com estado desconhecido vira erro sanitizado", async () => {
    nock(ORIGIN).get("/api/v1/payments/payments_abc").reply(200, {
      id: "payments_abc",
      status: "captured",
    });

    const error = await captureError(buildGateway().getPayment("payments_abc"));

    expect(error.kind).toBe("bad_request");
    expect(error.message).not.toContain("captured");
  });

  it("cancelPayment sem motivo envia corpo vazio", async () => {
    let sentBody: unknown;
    nock(ORIGIN)
      .post("/api/v1/payments/payments_abc/cancel", (body) => {
        sentBody = body;
        return true;
      })
      .reply(200, { id: "payments_abc", status: "cancelled" });

    await expect(buildGateway().cancelPayment("payments_abc")).resolves.toMatchObject({
      status: "CANCELLED",
    });
    expect(sentBody).toEqual({});
  });

  it("falha do provedor sai como GatewayError, sem token nem resposta interna", async () => {
    nock(ORIGIN)
      .post("/api/v1/payments/payments_abc/cancel")
      .times(3)
      .reply(500, { error: "request_error", trace: "stack interna" });

    const error = await captureError(buildGateway().cancelPayment("payments_abc"));

    expect(error.code).toBe("gateway_unavailable");
    expect(JSON.stringify({ message: error.message, details: error.details })).not.toMatch(
      /tok_ficticio|stack interna|request_error/,
    );
  });
});
