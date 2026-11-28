/**
 * Ponto de entrada: cria as dependências reais, sobe o servidor HTTP
 * e cuida do desligamento gracioso.
 *
 * Desligamento gracioso: ao receber SIGTERM (Docker, deploy) ou SIGINT (Ctrl+C),
 * o servidor para de aceitar conexões, termina as requisições em andamento e
 * fecha o banco antes de sair. Assim nenhuma compra fica pela metade.
 */
import { createApp } from "./app.js";
import { EnvValidationError, loadEnv, type Env } from "./config/env.js";
import { JuntosSeFazGateway } from "./gateways/juntosefaz.gateway.js";
import { createLogger } from "./lib/logger.js";
import { createPrismaClient } from "./lib/prisma.js";

/** Tempo máximo esperando requisições terminarem antes de forçar a saída. */
const SHUTDOWN_TIMEOUT_MS = 10_000;

function readEnvOrExit(): Env {
  try {
    return loadEnv();
  } catch (error) {
    if (error instanceof EnvValidationError) {
      // Ainda não há logger (ele depende da config), então vai direto para o stderr.
      process.stderr.write(`${error.message}\n\nConfira o .env (modelo em .env.example).\n`);
      process.exit(1);
    }
    throw error;
  }
}

const env = readEnvOrExit();
const logger = createLogger({ level: env.LOG_LEVEL, pretty: env.NODE_ENV === "development" });
const prisma = createPrismaClient(env.DATABASE_URL);

const gateway = new JuntosSeFazGateway({
  baseUrl: env.JUNTOSEFAZ_BASE_URL,
  token: env.JUNTOSEFAZ_TOKEN, // ⚠️ segredo: só existe no servidor
  timeoutMs: env.JUNTOSEFAZ_TIMEOUT_MS,
  logger,
});

const app = createApp({
  logger,
  checkDatabase: async () => {
    await prisma.$queryRaw`SELECT 1`;
  },
  prisma,
  gateway,
});

if (!env.JUNTOSEFAZ_TOKEN) {
  logger.warn("JUNTOSEFAZ_TOKEN vazio: o app sobe, mas não consegue gerar cobranças Pix.");
}

const server = app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, env: env.NODE_ENV },
    `servidor ouvindo em http://localhost:${env.PORT}`,
  );
});

function shutdown(signal: string) {
  logger.info({ signal }, "desligando...");

  const forceExit = setTimeout(() => {
    logger.error("desligamento demorou demais, saindo à força");
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExit.unref();

  server.close(() => {
    prisma
      .$disconnect()
      .then(() => {
        logger.info("desligado");
        process.exit(0);
      })
      .catch((error: unknown) => {
        logger.error({ err: error }, "erro ao fechar o banco");
        process.exit(1);
      });
  });
}

process.once("SIGTERM", () => shutdown("SIGTERM"));
process.once("SIGINT", () => shutdown("SIGINT"));
