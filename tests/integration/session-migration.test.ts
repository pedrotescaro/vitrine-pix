/** Aplica a cadeia real da 001 antes dos dados de legado e depois roda a migração da 002. */
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { copyFile, cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect, it } from "vitest";
import { Prisma } from "../../src/generated/prisma/client.js";
import { testDatabaseUrl } from "./helpers-env.js";
import { createUser, prisma } from "./helpers.js";

const run = promisify(execFile);
const prismaCli = join(
  dirname(createRequire(import.meta.url).resolve("prisma/package.json")),
  "build",
  "index.js",
);
const schemaFile = fileURLToPath(new URL("../../prisma/schema.prisma", import.meta.url));
const migrationsDirectory = fileURLToPath(new URL("../../prisma/migrations", import.meta.url));
const checkoutMigrations = ["20261127221923_init", "20261128002436_product_image"];

it(
  "preserva a compra sem dono e seu evento ao atualizar um schema da feature 001",
  { timeout: 60_000 },
  async () => {
    const schemaName = `teste_legado_${randomUUID().replaceAll("-", "")}`;
    const schema = Prisma.raw(`"${schemaName}"`);
    const testUrl = new URL(testDatabaseUrl());
    testUrl.searchParams.set("schema", schemaName);
    const fixture = await mkdtemp(join(tmpdir(), "vitrine-pix-migracao-"));
    const migrations = join(fixture, "migrations");
    const config = join(fixture, "prisma.config.mjs");
    const migrate = () =>
      run(process.execPath, [prismaCli, "migrate", "deploy", "--config", config], {
        env: { ...process.env, DATABASE_URL: testUrl.toString() },
        timeout: 25_000,
      });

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
      for (const name of checkoutMigrations) {
        await cp(join(migrationsDirectory, name), join(migrations, name), { recursive: true });
      }
      await migrate();

      // O schema isolado ainda tem apenas as tabelas da 001.
      const [before] = await prisma.$queryRaw<{ users: string | null }[]>`
      SELECT to_regclass(${`${schemaName}.users`})::text AS users
    `;
      expect(before?.users).toBeNull();
      await prisma.$executeRaw`
      INSERT INTO ${schema}.products (id, slug, title, description, price_cents)
      VALUES (${productId}::uuid, 'legado', 'Produto legado', 'Compra antes da migração', 3990)
    `;
      await prisma.$executeRaw`
      INSERT INTO ${schema}.payments (id, product_id, customer_name, customer_email, amount_cents, updated_at)
      VALUES (${paymentId}::uuid, ${productId}::uuid, 'Pessoa Teste', 'legado@example.test', 3990, NOW())
    `;
      await prisma.$executeRaw`
      INSERT INTO ${schema}.payment_events (id, payment_id, to_status, source)
      VALUES (${eventId}::uuid, ${paymentId}::uuid, 'PENDING', 'API')
    `;

      await cp(migrationsDirectory, migrations, { recursive: true });
      await migrate();
      const legacy = await prisma.$queryRaw`
      SELECT p.id, p.user_id AS "userId", p.amount_cents AS "amountCents", e.id AS "eventId"
      FROM ${schema}.payments p JOIN ${schema}.payment_events e ON e.payment_id = p.id
      WHERE p.id = ${paymentId}::uuid
    `;
      expect(legacy).toEqual([{ id: paymentId, userId: null, amountCents: 3990, eventId }]);
      const [after] = await prisma.$queryRaw<{ users: string | null }[]>`
      SELECT to_regclass(${`${schemaName}.users`})::text AS users
    `;
      expect(after?.users).toBe(`${schemaName}.users`);
    } finally {
      try {
        await prisma.$executeRaw`DROP SCHEMA IF EXISTS ${schema} CASCADE`;
      } finally {
        await rm(fixture, { recursive: true, force: true, maxRetries: 3 });
      }
    }
  },
);

it("exige e-mail único e impede excluir um usuário com compras", async () => {
  const { id, email } = await createUser({ email: "Pessoa@Example.Test" });
  expect(email).toBe("pessoa@example.test");
  await expect(createUser({ email: "pessoa@example.test" })).rejects.toMatchObject({
    code: "P2002",
  });

  const product = await prisma.product.create({
    data: { slug: "compra-dono", title: "Produto", description: "Teste de FK", priceCents: 3990 },
  });
  const payment = await prisma.payment.create({
    data: {
      productId: product.id,
      customerName: "Pessoa Teste",
      customerEmail: "pessoa@example.test",
      amountCents: 3990,
    },
  });
  await expect(
    prisma.payment.update({ where: { id: payment.id }, data: { userId: randomUUID() } }),
  ).rejects.toMatchObject({ code: "P2003" });
  await prisma.payment.update({ where: { id: payment.id }, data: { userId: id } });
  await expect(prisma.user.delete({ where: { id } })).rejects.toMatchObject({ code: "P2003" });
});
