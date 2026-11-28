/**
 * Roda antes de cada arquivo de teste de integração.
 *
 * - Bloqueia qualquer chamada HTTP real (só localhost, onde o Supertest sobe o app).
 * - Limpa as tabelas antes de cada teste, para um teste não depender do outro.
 */
import nock from "nock";
import { afterAll, afterEach, beforeAll, beforeEach } from "vitest";
import { prisma, testSessionStore } from "./helpers.js";

beforeAll(() => {
  nock.disableNetConnect();
  nock.enableNetConnect((host) => host.startsWith("127.0.0.1") || host.startsWith("localhost"));
});

beforeEach(async () => {
  await prisma.$executeRaw`
    TRUNCATE TABLE "session", "users", "webhook_deliveries", "payment_events", "payments", "products" RESTART IDENTITY CASCADE
  `;
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(async () => {
  nock.enableNetConnect();
  await Promise.all([prisma.$disconnect(), testSessionStore.close()]);
});
