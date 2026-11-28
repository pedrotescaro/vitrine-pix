/**
 * Utilitários dos testes de integração.
 *
 * Os testes de integração usam o app de verdade (`createApp`), o banco de TESTE
 * (`DATABASE_URL_TEST`, nunca o de desenvolvimento) e o adapter real do gateway
 * apontando para uma URL inventada, interceptada pelo nock.
 */
import { createHmac } from "node:crypto";
import bcrypt from "bcrypt";
import nock from "nock";
import { pino } from "pino";
import type { PaymentStatus } from "../../src/generated/prisma/enums.js";
import request from "supertest";
import { createApp } from "../../src/app.js";
import type { RateLimitOptions } from "../../src/middlewares/rate-limit.js";
import { JuntosSeFazGateway } from "../../src/gateways/juntosefaz.gateway.js";
import { createPrismaClient } from "../../src/lib/prisma.js";
import { createSessionStore } from "../../src/modules/auth/session.js";
import { testDatabaseUrl } from "./helpers-env.js";

export const GATEWAY_ORIGIN = "https://gateway.test";
export const GATEWAY_BASE_URL = `${GATEWAY_ORIGIN}/api/v1`;
export const TEST_SESSION_SECRET = "segredo-ficticio-dos-testes-de-sessao";
export const TEST_USER_PASSWORD = "SenhaFicticia123";

const databaseUrl = testDatabaseUrl();
export const prisma = createPrismaClient(databaseUrl);

const silentLogger = pino({ level: "silent" });
export const testSessionStore = createSessionStore(databaseUrl, silentLogger);

/** Segredo fictício do webhook. Nunca é o valor do `.env`. */
export const TEST_WEBHOOK_SECRET = "segredo-ficticio-do-webhook-com-32-caracteres";

interface TestAppOptions {
  /**
   * Troca o `fetch` do adapter para simular um gateway que não responde:
   * o nock (v15) não aplica `.delay()` ao `fetch` nativo, então o timeout é testado assim.
   */
  fetch?: typeof fetch;
  /** Limite de compras por janela. Padrão alto, para o rate limit não interferir nos outros testes. */
  paymentRateLimit?: RateLimitOptions;
  /** Liga as rotas do modo demonstração. Padrão: desligado, como em produção. */
  enableSimulator?: boolean;
}

/** HMAC SHA-256 hexadecimal do corpo, no formato do cabeçalho `x-signature`. */
export function signWebhook(body: string, secret = TEST_WEBHOOK_SECRET): string {
  return createHmac("sha256", secret).update(body).digest("hex");
}

/** Gateway falso respondendo à consulta de um pagamento. */
export function mockGatewayGet(gatewayPaymentId: string, status: string) {
  return nock(GATEWAY_ORIGIN)
    .get(`/api/v1/payments/${gatewayPaymentId}`)
    .reply(200, { id: gatewayPaymentId, type: "payments", status, simulated: true });
}

/** Gateway falso respondendo a uma ação (cancel, approve, decline, expire). */
export function mockGatewayAction(gatewayPaymentId: string, action: string, status: string) {
  return nock(GATEWAY_ORIGIN)
    .post(`/api/v1/payments/${gatewayPaymentId}/${action}`)
    .reply(200, { id: gatewayPaymentId, type: "payments", status, simulated: true });
}

/** Pagamento pronto no banco, com id do gateway e evento de criação. */
export async function createStoredPayment(
  options: {
    userId?: string | null;
    status?: PaymentStatus;
    gatewayPaymentId?: string | null;
  } = {},
) {
  const product = await createProduct({ title: "E-book Teste" });
  return prisma.payment.create({
    data: {
      productId: product.id,
      customerName: "Fulano de Tal",
      customerEmail: "fulano@example.test",
      amountCents: product.priceCents,
      status: options.status ?? "PENDING",
      gatewayPaymentId:
        options.gatewayPaymentId === undefined ? "payments_abc" : options.gatewayPaymentId,
      pixCode: "SIMULATED_PIX_NOT_PAYABLE_payments_abc",
      ...(options.userId && { userId: options.userId }),
      events: { create: { fromStatus: null, toStatus: "PENDING", source: "API" } },
    },
  });
}

export function buildTestApp(options: TestAppOptions = {}) {
  return createApp({
    logger: silentLogger,
    checkDatabase: async () => {
      await prisma.$queryRaw`SELECT 1`;
    },
    paymentRateLimit: options.paymentRateLimit ?? { windowMs: 60_000, limit: 1000 },
    webhookSecret: TEST_WEBHOOK_SECRET,
    enableSimulator: options.enableSimulator ?? false,
    prisma,
    session: { store: testSessionStore.store, secret: TEST_SESSION_SECRET, secureCookies: false },
    gateway: new JuntosSeFazGateway({
      baseUrl: GATEWAY_BASE_URL,
      token: "token-de-teste",
      timeoutMs: 200,
      retryDelaysMs: [1, 1],
      logger: silentLogger,
      ...(options.fetch && { fetch: options.fetch }),
    }),
  });
}

/** `fetch` que nunca responde: só termina quando o adapter aborta por timeout. */
export const hangingFetch: typeof fetch = (_url, init) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () =>
      reject(new DOMException("aborted", "AbortError")),
    );
  });

let productCounter = 0;
let userCounter = 0;

/** Cria uma conta fictícia com hash de baixo custo para a suíte. */
export async function createUser(
  overrides: { name?: string; email?: string; password?: string } = {},
) {
  userCounter += 1;
  return prisma.user.create({
    data: {
      name: overrides.name ?? `Pessoa Teste ${userCounter}`,
      email: (overrides.email ?? `pessoa-${userCounter}@example.test`).trim().toLowerCase(),
      passwordHash: await bcrypt.hash(overrides.password ?? TEST_USER_PASSWORD, 4),
    },
  });
}

export async function loginAgent(
  app = buildTestApp(),
  user?: { email: string },
  password = TEST_USER_PASSWORD,
) {
  const account = user ?? (await createUser());
  const agent = request.agent(app);
  await agent.post("/api/v1/auth/login").send({ email: account.email, password }).expect(200);
  return agent;
}

export function readCsrfToken(html: string): string {
  const token = /name="_csrf"\s+value="([^"]+)"/.exec(html)?.[1];
  if (!token) throw new Error("O formulário precisa conter um token CSRF.");
  return token;
}

export async function getCsrfToken(
  agent: ReturnType<typeof request.agent>,
  path: string,
): Promise<string> {
  const response = await agent.get(path).expect(200);
  return readCsrfToken(response.text);
}

/** Cria um produto no banco de teste. */
export function createProduct(
  overrides: { active?: boolean; priceCents?: number; title?: string; imageUrl?: string } = {},
) {
  productCounter += 1;
  return prisma.product.create({
    data: {
      slug: `produto-teste-${productCounter}`,
      title: overrides.title ?? `Produto Teste ${productCounter}`,
      description: "Descrição de teste",
      priceCents: overrides.priceCents ?? 3990,
      active: overrides.active ?? true,
      imageUrl: overrides.imageUrl ?? null,
    },
  });
}

/** Resposta de criação no formato real do staging (docs/gateway/samples.md). */
export function gatewayCreatedResponse(reference: string, status = "pending") {
  return {
    amount: 39.9,
    currency: "BRL",
    reference,
    method: "pix",
    id: "payments_4fcb128a6ea54d97",
    type: "payments",
    status,
    environment: "staging",
    simulated: true,
    created_at: "2026-11-27T23:36:36.011Z",
    pix_code: "SIMULATED_PIX_NOT_PAYABLE_payments_4fcb128a6ea54d97",
  };
}
