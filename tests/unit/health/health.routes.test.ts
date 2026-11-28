import session from "express-session";
import { pino } from "pino";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../src/app.js";
import type { PaymentGateway } from "../../../src/gateways/payment-gateway.js";
import type { PrismaClient } from "../../../src/lib/prisma.js";

/**
 * O /health é testado pelo app completo (createApp), com a checagem de banco
 * substituída por uma função falsa. Assim o teste não precisa de Postgres.
 */
function buildApp(checkDatabase: () => Promise<void>) {
  return createApp({
    logger: pino({ level: "silent" }),
    checkDatabase,
    // O /health não usa banco nem gateway diretamente: objetos vazios bastam aqui.
    prisma: {} as PrismaClient,
    gateway: {} as PaymentGateway,
    webhookSecret: "segredo-ficticio-do-webhook-do-health",
    session: {
      store: new session.MemoryStore(),
      secret: "segredo-ficticio-do-teste-de-health",
      secureCookies: false,
    },
  });
}

describe("GET /health", () => {
  it("responde 200 quando o banco está acessível", async () => {
    const res = await request(buildApp(() => Promise.resolve())).get("/health");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "ok", checks: { database: "ok" } });
    expect(typeof res.body.uptime).toBe("number");
  });

  it("responde 503 quando o banco está fora do ar", async () => {
    const res = await request(buildApp(() => Promise.reject(new Error("connection refused")))).get(
      "/health",
    );

    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ status: "error", checks: { database: "down" } });
    expect(JSON.stringify(res.body)).not.toContain("connection refused");
  });

  it("envia cabeçalhos de segurança (helmet)", async () => {
    const res = await request(buildApp(() => Promise.resolve())).get("/health");

    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });
});
