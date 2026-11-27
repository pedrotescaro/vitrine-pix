/**
 * Monta a aplicação Express (sem abrir porta).
 *
 * `createApp` recebe as dependências prontas (logger, banco e gateway de pagamento).
 * Isso é injeção de dependência: nos testes passamos versões falsas e testamos o app
 * inteiro com Supertest, sem banco e sem rede. Quem cria as dependências reais e chama
 * `listen` é o `server.ts`.
 */
import { fileURLToPath } from "node:url";
import express, { type Express } from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import type { PaymentGateway } from "./gateways/payment-gateway.js";
import type { Logger } from "./lib/logger.js";
import type { PrismaClient } from "./lib/prisma.js";
import { createErrorHandler } from "./middlewares/error-handler.js";
import { notFoundHandler } from "./middlewares/not-found.js";
import { createHealthRouter } from "./modules/health/health.routes.js";
import { PaymentRepository } from "./modules/payments/payment.repository.js";
import { createPaymentRoutes } from "./modules/payments/payment.routes.js";
import { PaymentService } from "./modules/payments/payment.service.js";
import { ProductRepository } from "./modules/products/product.repository.js";
import { createProductRoutes } from "./modules/products/product.routes.js";
import { ProductService } from "./modules/products/product.service.js";

export interface AppDependencies {
  logger: Logger;
  /** Verifica se o banco responde (usado pelo /health). */
  checkDatabase: () => Promise<void>;
  prisma: PrismaClient;
  /** Qualquer implementação de PaymentGateway (hoje, a Juntos Se Faz). */
  gateway: PaymentGateway;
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

  // Monta as camadas: repository (banco) → service (regras) → routes (HTTP).
  const productRepository = new ProductRepository(deps.prisma);
  const paymentService = new PaymentService({
    payments: new PaymentRepository(deps.prisma),
    products: productRepository,
    gateway: deps.gateway,
    logger: deps.logger,
  });

  const api = express.Router();
  api.use(createProductRoutes(new ProductService(productRepository)));
  api.use(createPaymentRoutes(paymentService));
  app.use("/api/v1", api);

  // Fase 3: páginas EJS.

  app.use(notFoundHandler);
  app.use(createErrorHandler(deps.logger));

  return app;
}
