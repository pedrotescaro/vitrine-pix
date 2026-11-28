/**
 * Utilitários dos testes de integração.
 *
 * Os testes de integração usam o app de verdade (`createApp`), o banco de TESTE
 * (`DATABASE_URL_TEST`, nunca o de desenvolvimento) e o adapter real do gateway
 * apontando para uma URL inventada, interceptada pelo nock.
 */
import { pino } from "pino";
import { createApp } from "../../src/app.js";
import type { RateLimitOptions } from "../../src/middlewares/rate-limit.js";
import { JuntosSeFazGateway } from "../../src/gateways/juntosefaz.gateway.js";
import { createPrismaClient } from "../../src/lib/prisma.js";
import { testDatabaseUrl } from "./helpers-env.js";

export const GATEWAY_ORIGIN = "https://gateway.test";
export const GATEWAY_BASE_URL = `${GATEWAY_ORIGIN}/api/v1`;

export const prisma = createPrismaClient(testDatabaseUrl());

const silentLogger = pino({ level: "silent" });

interface TestAppOptions {
  /**
   * Troca o `fetch` do adapter para simular um gateway que não responde:
   * o nock (v15) não aplica `.delay()` ao `fetch` nativo, então o timeout é testado assim.
   */
  fetch?: typeof fetch;
  /** Limite de compras por janela. Padrão alto, para o rate limit não interferir nos outros testes. */
  paymentRateLimit?: RateLimitOptions;
}

export function buildTestApp(options: TestAppOptions = {}) {
  return createApp({
    logger: silentLogger,
    checkDatabase: async () => {
      await prisma.$queryRaw`SELECT 1`;
    },
    paymentRateLimit: options.paymentRateLimit ?? { windowMs: 60_000, limit: 1000 },
    prisma,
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
