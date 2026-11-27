/**
 * Configuração da CLI do Prisma 7 (migrate, generate, db seed).
 *
 * O Prisma 7 não lê o `.env` sozinho, então carregamos aqui com o recurso nativo do Node.
 * Usamos `process.env` em vez do helper `env()` do Prisma porque o `env()` lança erro
 * quando a variável não existe, e o `prisma generate` (rodado na CI e no build do Docker)
 * não precisa de banco.
 */
import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

if (existsSync(".env")) {
  process.loadEnvFile(".env");
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env.DATABASE_URL ?? "",
  },
});
