/**
 * Leitura da URL do banco de teste, separada de helpers.ts para o global-setup
 * não criar um client do Prisma só para descobrir a URL.
 */
import { existsSync } from "node:fs";

/** Lê DATABASE_URL_TEST do ambiente (CI) ou do .env (máquina local). */
export function testDatabaseUrl(): string {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const url = process.env.DATABASE_URL_TEST;
  if (!url) {
    throw new Error("DATABASE_URL_TEST não definido. Veja .env.example (banco vitrine_test).");
  }
  return url;
}
