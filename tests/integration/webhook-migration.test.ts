/**
 * Migração da feature 003: tabela `webhook_deliveries`.
 *
 * Dois cenários: banco novo (o banco de teste, já migrado pelo global-setup) e um schema
 * isolado com as migrations da 002 e dados reais de compra antes da migração nova.
 */
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { copyFile, cp, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { Prisma } from "../../src/generated/prisma/client.js";
import { testDatabaseUrl } from "./helpers-env.js";
import { createProduct, createUser, prisma } from "./helpers.js";

const run = promisify(execFile);
const prismaCli = join(
  dirname(createRequire(import.meta.url).resolve("prisma/package.json")),
  "build",
  "index.js",
);
const schemaFile = fileURLToPath(new URL("../../prisma/schema.prisma", import.meta.url));
const migrationsDirectory = fileURLToPath(new URL("../../prisma/migrations", import.meta.url));
const accountMigrations = [
  "20261127221923_init",
  "20261128002436_product_image",
  "20261128013500_users_and_sessions",
];

async function createPayment() {
  const owner = await createUser();
  const product = await createProduct();
  return prisma.payment.create({
    data: {
      userId: owner.id,
      productId: product.id,
      customerName: "Pessoa Teste",
      customerEmail: "pessoa@example.test",
      amountCents: product.priceCents,
    },
  });
}

function delivery(eventId: string, overrides: Partial<Prisma.WebhookDeliveryCreateManyInput> = {}) {
  const now = new Date();
  return {
    eventId,
    signatureValid: true,
    status: "PROCESSED" as const,
    receivedAt: now,
    processedAt: now,
    ...overrides,
  };
}

describe("tabela webhook_deliveries em banco novo", () => {
  it("reserva o eventId só para a primeira entrega autêntica não duplicada", async () => {
    await prisma.webhookDelivery.create({ data: delivery("evt_1") });

    await expect(prisma.webhookDelivery.create({ data: delivery("evt_1") })).rejects.toMatchObject({
      code: "P2002",
    });
    // Duplicatas e assinaturas inválidas podem repetir o eventId: cada tentativa vira uma linha.
    await prisma.webhookDelivery.create({
      data: delivery("evt_1", { status: "IGNORED_DUPLICATE" }),
    });
    await prisma.webhookDelivery.create({
      data: delivery("evt_1", { status: "IGNORED_DUPLICATE" }),
    });
    await prisma.webhookDelivery.create({
      data: delivery("evt_1", { signatureValid: false, status: "REJECTED" }),
    });

    expect(await prisma.webhookDelivery.count({ where: { eventId: "evt_1" } })).toBe(4);
  });

  it("aceita paymentId nulo e solta a referência quando o pagamento some", async () => {
    const payment = await createPayment();
    await prisma.webhookDelivery.create({ data: delivery("evt_sem_pagamento") });
    const linked = await prisma.webhookDelivery.create({
      data: delivery("evt_com_pagamento", { paymentId: payment.id }),
    });

    await prisma.payment.delete({ where: { id: payment.id } });

    const after = await prisma.webhookDelivery.findUniqueOrThrow({ where: { id: linked.id } });
    expect(after.paymentId).toBeNull();
  });

  it("recusa paymentId que não existe", async () => {
    await expect(
      prisma.webhookDelivery.create({ data: delivery("evt_fk", { paymentId: randomUUID() }) }),
    ).rejects.toMatchObject({ code: "P2003" });
  });

  it("cria os índices de idempotência e de consulta por pagamento", async () => {
    const indexes = await prisma.$queryRaw<{ indexname: string; indexdef: string }[]>`
      SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'webhook_deliveries'
    `;
    const byName = Object.fromEntries(indexes.map((index) => [index.indexname, index.indexdef]));

    expect(byName.webhook_deliveries_event_id_key).toMatch(/UNIQUE INDEX .*\(event_id\) WHERE/);
    expect(byName.webhook_deliveries_event_id_key).toContain("signature_valid = true");
    expect(byName.webhook_deliveries_payment_id_received_at_idx).toContain(
      "(payment_id, received_at)",
    );
  });
});

it(
  "preserva pagamentos e eventos da feature 002 ao aplicar a migração",
  { timeout: 60_000 },
  async () => {
    const schemaName = `teste_webhook_${randomUUID().replaceAll("-", "")}`;
    const schema = Prisma.raw(`"${schemaName}"`);
    const testUrl = new URL(testDatabaseUrl());
    testUrl.searchParams.set("schema", schemaName);
    const fixture = await mkdtemp(join(tmpdir(), "vitrine-pix-webhook-"));
    const migrations = join(fixture, "migrations");
    const config = join(fixture, "prisma.config.mjs");
    const migrate = () =>
      run(process.execPath, [prismaCli, "migrate", "deploy", "--config", config], {
        env: { ...process.env, DATABASE_URL: testUrl.toString() },
        timeout: 25_000,
      });

    const userId = randomUUID();
    const productId = randomUUID();
    const paymentId = randomUUID();
    const eventId = randomUUID();
    try {
      await mkdir(migrations);
      await copyFile(schemaFile, join(fixture, "schema.prisma"));
      await copyFile(
        join(migrationsDirectory, "migration_lock.toml"),
        join(migrations, "migration_lock.toml"),
      );
      await writeFile(
        config,
        `export default {
      schema: "./schema.prisma",
      migrations: { path: "./migrations" },
      datasource: { url: process.env.DATABASE_URL },
    };`,
      );
      for (const name of accountMigrations) {
        await cp(join(migrationsDirectory, name), join(migrations, name), { recursive: true });
      }
      await migrate();

      await prisma.$executeRaw`
      INSERT INTO ${schema}.users (id, name, email, password_hash)
      VALUES (${userId}::uuid, 'Pessoa Teste', 'dono@example.test', 'hash-ficticio')
    `;
      await prisma.$executeRaw`
      INSERT INTO ${schema}.products (id, slug, title, description, price_cents)
      VALUES (${productId}::uuid, 'produto-002', 'Produto da 002', 'Compra antes da migração', 3990)
    `;
      await prisma.$executeRaw`
      INSERT INTO ${schema}.payments (id, user_id, product_id, customer_name, customer_email, amount_cents, status, updated_at)
      VALUES (${paymentId}::uuid, ${userId}::uuid, ${productId}::uuid, 'Pessoa Teste', 'dono@example.test', 3990, 'APPROVED', NOW())
    `;
      await prisma.$executeRaw`
      INSERT INTO ${schema}.payment_events (id, payment_id, from_status, to_status, source)
      VALUES (${eventId}::uuid, ${paymentId}::uuid, 'PENDING', 'APPROVED', 'API')
    `;

      const pending = (await readdir(migrationsDirectory)).filter(
        (name) => !accountMigrations.includes(name) && name !== "migration_lock.toml",
      );
      expect(pending.some((name) => name.endsWith("_webhook_deliveries"))).toBe(true);
      await cp(migrationsDirectory, migrations, { recursive: true });
      await migrate();

      const preserved = await prisma.$queryRaw`
      SELECT p.id, p.user_id AS "userId", p.status::text AS status, e.id AS "eventId"
      FROM ${schema}.payments p JOIN ${schema}.payment_events e ON e.payment_id = p.id
      WHERE p.id = ${paymentId}::uuid
    `;
      expect(preserved).toEqual([{ id: paymentId, userId, status: "APPROVED", eventId }]);
      const [table] = await prisma.$queryRaw<{ deliveries: string | null }[]>`
      SELECT to_regclass(${`${schemaName}.webhook_deliveries`})::text AS deliveries
    `;
      expect(table?.deliveries).toBe(`${schemaName}.webhook_deliveries`);
    } finally {
      try {
        await prisma.$executeRaw`DROP SCHEMA IF EXISTS ${schema} CASCADE`;
      } finally {
        await rm(fixture, { recursive: true, force: true, maxRetries: 3 });
      }
    }
  },
);
