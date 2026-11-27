/**
 * Roda UMA vez antes de todos os testes de integração:
 * aplica as migrations no banco de teste (vitrine_test).
 */
import { execSync } from "node:child_process";
import { testDatabaseUrl } from "./helpers-env.js";

export default function setup() {
  execSync("npx prisma migrate deploy", {
    stdio: "pipe",
    env: { ...process.env, DATABASE_URL: testDatabaseUrl() },
  });
}
