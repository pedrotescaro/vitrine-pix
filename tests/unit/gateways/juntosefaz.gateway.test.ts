import { Writable } from "node:stream";
import nock from "nock";
import { pino } from "pino";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { GatewayError } from "../../../src/gateways/gateway.errors.js";
import { JuntosSeFazGateway } from "../../../src/gateways/juntosefaz.gateway.js";
import type { CreateGatewayPaymentInput } from "../../../src/gateways/payment-gateway.js";
import { REDACTED_PATHS } from "../../../src/lib/logger.js";

/**
 * O adapter é testado contra um gateway falso (nock), nunca contra o staging real.
 * A URL base é inventada (gateway.test), então nada sai da máquina.
 */
const ORIGIN = "https://gateway.test";
const BASE_URL = `${ORIGIN}/api/v1`;
const TOKEN = "tok_teste_super_secreto";

const input: CreateGatewayPaymentInput = {
  reference: "3f1c2a9e-7b4d-4c1e-9a2f-1d2e3f4a5b6c",
  amountCents: 3990,
  currency: "BRL",
  method: "pix",
  customerName: "Fulano de Tal",
  customerEmail: "fulano@exemplo.com",
  description: "E-book Node.js do Zero",
};

/** Resposta real de criação (formato de docs/gateway/samples.md). */
const createdResponse = {
  amount: 39.9,
  currency: "BRL",
  reference: input.reference,
  method: "pix",
  id: "payments_4fcb128a6ea54d97",
  type: "payments",
  status: "pending",
  environment: "staging",
  simulated: true,
  created_at: "2026-11-27T23:36:36.011Z",
  pix_code: "SIMULATED_PIX_NOT_PAYABLE_payments_4fcb128a6ea54d97",
};

/** Logger que guarda as linhas em memória, para conferir o que foi logado. */
function memoryLogger() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  const logger = pino(
    { level: "debug", redact: { paths: REDACTED_PATHS, censor: "[REDACTED]" } },
    stream,
  );
  return { logger, lines };
}

function buildGateway(
  overrides: Partial<ConstructorParameters<typeof JuntosSeFazGateway>[0]> = {},
) {
  const { logger, lines } = memoryLogger();
  const gateway = new JuntosSeFazGateway({
    baseUrl: BASE_URL,
    token: TOKEN,
    timeoutMs: 1000,
    retryDelaysMs: [1, 1], // backoff curto para o teste não demorar
    logger,
    ...overrides,
  });
  return { gateway, lines };
}

/** Executa e devolve o erro lançado (falha o teste se não lançar). */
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

describe("JuntosSeFazGateway.createPayment", () => {
  it("envia valor decimal, reference e cabeçalhos corretos e traduz a resposta", async () => {
    let sentBody: unknown;
    const scope = nock(ORIGIN, {
      reqheaders: {
        authorization: `Bearer ${TOKEN}`,
        "content-type": "application/json",
      },
    })
      .post("/api/v1/payments", (body) => {
        sentBody = body;
        return true;
      })
      .reply(201, createdResponse);

    const { gateway } = buildGateway();
    const result = await gateway.createPayment(input);

    expect(sentBody).toEqual({
      amount: 39.9, // centavos convertidos só aqui, no adapter
      currency: "BRL",
      reference: input.reference, // id do nosso pagamento = chave de idempotência
      method: "pix",
      name: "Fulano de Tal",
      email: "fulano@exemplo.com",
      description: "E-book Node.js do Zero",
    });
    expect(result).toMatchObject({
      gatewayPaymentId: "payments_4fcb128a6ea54d97",
      status: "PENDING",
      pixCode: "SIMULATED_PIX_NOT_PAYABLE_payments_4fcb128a6ea54d97",
    });
    expect(scope.isDone()).toBe(true);
  });

  it.each([
    ["approved", "APPROVED"],
    ["declined", "DECLINED"],
    ["failed", "FAILED"],
  ])("traduz status %s do gateway para %s", async (gatewayStatus, ours) => {
    nock(ORIGIN)
      .post("/api/v1/payments")
      .reply(201, { ...createdResponse, status: gatewayStatus });

    const { gateway } = buildGateway();
    await expect(gateway.createPayment(input)).resolves.toMatchObject({ status: ours });
  });

  it("status desconhecido do gateway vira bad_request (não inventamos equivalência)", async () => {
    nock(ORIGIN)
      .post("/api/v1/payments")
      .reply(201, { ...createdResponse, status: "captured" });

    const { gateway } = buildGateway();
    const error = await captureError(gateway.createPayment(input));
    expect(error.kind).toBe("bad_request");
  });

  it("resposta fora do formato esperado vira bad_request", async () => {
    nock(ORIGIN).post("/api/v1/payments").reply(201, { ok: true });

    const { gateway } = buildGateway();
    const error = await captureError(gateway.createPayment(input));
    expect(error.kind).toBe("bad_request");
  });

  it("token vazio: falha como unavailable sem fazer requisição", async () => {
    const scope = nock(ORIGIN).post("/api/v1/payments").reply(201, createdResponse);

    const { gateway } = buildGateway({ token: "" });
    const error = await captureError(gateway.createPayment(input));

    expect(error.kind).toBe("unavailable");
    expect(scope.isDone()).toBe(false);
  });

  describe("mapeamento de erros HTTP (sem retry)", () => {
    it.each([
      [401, { error: "invalid_token" }, "unavailable", 502, "gateway_unavailable"],
      [404, { error: "endpoint_not_found" }, "unavailable", 502, "gateway_unavailable"],
      [422, { error: "invalid_amount" }, "invalid_amount", 400, "invalid_amount"],
      [400, { error: "request_error" }, "bad_request", 500, "internal_error"],
      [413, { error: "request_error" }, "bad_request", 500, "internal_error"],
    ])(
      "HTTP %i → %s (%i %s), uma única tentativa",
      async (status, body, kind, httpStatus, code) => {
        // Duas respostas cadastradas: se houvesse retry, a segunda (201) seria usada.
        nock(ORIGIN).post("/api/v1/payments").reply(status, body);
        const second = nock(ORIGIN).post("/api/v1/payments").reply(201, createdResponse);

        const { gateway } = buildGateway();
        const error = await captureError(gateway.createPayment(input));

        expect(error).toMatchObject({ kind, status: httpStatus, code });
        expect(second.isDone()).toBe(false);
      },
    );
  });

  describe("retry com backoff (só 429 e 5xx)", () => {
    it("503 que se recupera na terceira tentativa dá certo", async () => {
      const scope = nock(ORIGIN)
        .post("/api/v1/payments")
        .times(2)
        .reply(503, { error: "sandbox_unavailable" })
        .post("/api/v1/payments")
        .reply(201, createdResponse);

      const { gateway } = buildGateway();
      await expect(gateway.createPayment(input)).resolves.toMatchObject({ status: "PENDING" });
      expect(scope.isDone()).toBe(true);
    });

    it("429 em todas as 3 tentativas → rate_limited (503)", async () => {
      const scope = nock(ORIGIN).post("/api/v1/payments").times(3).reply(429, "Too many requests");

      const { gateway } = buildGateway();
      const error = await captureError(gateway.createPayment(input));

      expect(error).toMatchObject({
        kind: "rate_limited",
        status: 503,
        code: "gateway_rate_limited",
      });
      expect(scope.isDone()).toBe(true); // exatamente 3 chamadas: 1 + 2 retries
    });

    it("500 em todas as tentativas → unavailable (502)", async () => {
      const scope = nock(ORIGIN)
        .post("/api/v1/payments")
        .times(3)
        .reply(500, { error: "request_error" });

      const { gateway } = buildGateway();
      const error = await captureError(gateway.createPayment(input));

      expect(error).toMatchObject({ kind: "unavailable", status: 502 });
      expect(scope.isDone()).toBe(true);
    });
  });

  it("timeout → gateway_timeout (504) e NÃO repete (evita cobrança duplicada)", async () => {
    let calls = 0;
    // fetch falso que nunca responde: só termina quando o adapter aborta.
    const hangingFetch: typeof fetch = (_url, init) => {
      calls += 1;
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("aborted", "AbortError")),
        );
      });
    };

    const { gateway } = buildGateway({ timeoutMs: 20, fetch: hangingFetch });
    const error = await captureError(gateway.createPayment(input));

    expect(error).toMatchObject({ kind: "timeout", status: 504, code: "gateway_timeout" });
    expect(calls).toBe(1);
  });

  it("falha de conexão (DNS, conexão recusada) → unavailable (502), sem retry", async () => {
    let calls = 0;
    // fetch falso que falha antes de qualquer resposta HTTP, como o Node faz sem rede.
    const offlineFetch: typeof fetch = () => {
      calls += 1;
      return Promise.reject(new TypeError("fetch failed"));
    };

    const { gateway } = buildGateway({ fetch: offlineFetch });
    const error = await captureError(gateway.createPayment(input));

    expect(error).toMatchObject({ kind: "unavailable", status: 502, code: "gateway_unavailable" });
    expect(calls).toBe(1);
  });

  it("nunca expõe o token em erro ou log", async () => {
    nock(ORIGIN).post("/api/v1/payments").reply(401, { error: "invalid_token" });

    const { gateway, lines } = buildGateway();
    const error = await captureError(gateway.createPayment(input));

    expect(error.message).not.toContain(TOKEN);
    expect(JSON.stringify(error)).not.toContain(TOKEN);
    expect(lines.join("\n")).not.toContain(TOKEN);
    expect(lines.length).toBeGreaterThan(0); // a chamada foi logada (método, rota, status)
  });
});

describe("JuntosSeFazGateway: consulta e ações", () => {
  it("getPayment traduz a resposta mínima do staging (sem pix_code)", async () => {
    nock(ORIGIN).get("/api/v1/payments/payments_abc").reply(200, {
      id: "payments_abc",
      type: "payments",
      status: "pending",
      environment: "staging",
      simulated: true,
      created_at: "2026-11-27T23:36:37.095Z",
    });

    const { gateway } = buildGateway();
    await expect(gateway.getPayment("payments_abc")).resolves.toMatchObject({
      gatewayPaymentId: "payments_abc",
      status: "PENDING",
      pixCode: null,
    });
  });

  it.each([
    ["cancelPayment", "cancel", "cancelled", "CANCELLED"],
    ["refundPayment", "refund", "refunded", "REFUNDED"],
  ] as const)(
    "%s chama /%s com reason e traduz %s",
    async (method, action, gatewayStatus, ours) => {
      let sentBody: unknown;
      nock(ORIGIN)
        .post(`/api/v1/payments/payments_abc/${action}`, (body) => {
          sentBody = body;
          return true;
        })
        .reply(200, { reason: "teste", id: "payments_abc", status: gatewayStatus });

      const { gateway } = buildGateway();
      await expect(gateway[method]("payments_abc", "teste")).resolves.toMatchObject({
        status: ours,
      });
      expect(sentBody).toEqual({ reason: "teste" });
    },
  );

  it("codifica o id na URL (não permite trocar de rota)", async () => {
    const scope = nock(ORIGIN).get("/api/v1/payments/..%2Fbalance").reply(200, {
      id: "x",
      status: "pending",
    });

    const { gateway } = buildGateway();
    await gateway.getPayment("../balance");
    expect(scope.isDone()).toBe(true);
  });
});
