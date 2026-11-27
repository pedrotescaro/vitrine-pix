/**
 * Monta a aplicação Express (sem abrir porta).
 *
 * `createApp` recebe as dependências prontas (logger, banco, e na Fase 2 o gateway).
 * Isso é injeção de dependência: nos testes passamos versões falsas e testamos o app
 * inteiro com Supertest, sem banco e sem rede. Quem cria as dependências reais e chama
 * `listen` é o `server.ts`.
 */
import { fileURLToPath } from "node:url";
import express, { type Express } from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import type { Logger } from "./lib/logger.js";
import { createErrorHandler } from "./middlewares/error-handler.js";
import { notFoundHandler } from "./middlewares/not-found.js";
import { createHealthRouter } from "./modules/health/health.routes.js";

export interface AppDependencies {
  logger: Logger;
  /** Verifica se o banco responde (usado pelo /health). */
  checkDatabase: () => Promise<void>;
}

/** Limite do corpo JSON: o mesmo do gateway (32 KB), suficiente para qualquer formulário. */
const JSON_BODY_LIMIT = "32kb";

const publicDir = fileURLToPath(new URL("./public", import.meta.url));

export function createApp(deps: AppDependencies): Express {
  const app = express();

  // Esconde "X-Powered-By: Express" (não precisamos anunciar a tecnologia).
  app.disable("x-powered-by");
  // Atrás de proxy (Render, Railway, load balancer): confia no primeiro salto para o IP real.
  app.set("trust proxy", 1);

  // Cabeçalhos de segurança (CSP, nosniff, HSTS etc.).
  app.use(helmet());

  // Log de cada requisição, com id e tempo de resposta. O /health fica fora para não poluir.
  app.use(
    pinoHttp({
      logger: deps.logger,
      autoLogging: { ignore: (req) => req.url === "/health" },
    }),
  );

  app.use(express.json({ limit: JSON_BODY_LIMIT }));
  app.use(express.urlencoded({ extended: false, limit: JSON_BODY_LIMIT }));

  // Arquivos estáticos (logo, CSS e JS das páginas).
  app.use(express.static(publicDir, { maxAge: "1h", index: false }));

  app.use(createHealthRouter({ checkDatabase: deps.checkDatabase }));

  // Fase 2: rotas /api/v1 de produtos e pagamentos. Fase 3: páginas EJS.

  app.use(notFoundHandler);
  app.use(createErrorHandler(deps.logger));

  return app;
}
