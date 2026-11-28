/**
 * Monta a aplicação Express (sem abrir porta).
 *
 * `createApp` recebe as dependências prontas (logger, banco e gateway de pagamento).
 * Isso é injeção de dependência: nos testes passamos versões falsas e testamos o app
 * inteiro com Supertest, sem banco e sem rede. Quem cria as dependências reais e chama
 * `listen` é o `server.ts`.
 *
 * Ordem dos middlewares (importa, porque o Express executa de cima para baixo):
 *   segurança → log → leitura do corpo → estáticos → rate limit → rotas → 404 → erros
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
import {
  createPaymentRateLimit,
  DEFAULT_PAYMENT_RATE_LIMIT,
  type RateLimitOptions,
} from "./middlewares/rate-limit.js";
import { createHealthRouter } from "./modules/health/health.routes.js";
import { createPagesRoutes } from "./modules/pages/pages.routes.js";
import { failureMessage, formatBRL, statusView, summarize } from "./modules/pages/view-helpers.js";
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
  /** Limite de compras por IP. Padrão: DEFAULT_PAYMENT_RATE_LIMIT (10 por minuto). */
  paymentRateLimit?: RateLimitOptions;
}

/** Limite do corpo (JSON e formulário): o mesmo do gateway (32 KB), suficiente para tudo aqui. */
const BODY_LIMIT = "32kb";

// Caminhos relativos a este arquivo: funcionam em src/ (dev, tsx) e em dist/src/ (produção).
const publicDir = fileURLToPath(new URL("./public", import.meta.url));
const viewsDir = fileURLToPath(new URL("./views", import.meta.url));

export function createApp(deps: AppDependencies): Express {
  const app = express();

  // Esconde "X-Powered-By: Express" (não precisamos anunciar a tecnologia).
  app.disable("x-powered-by");
  // Atrás de proxy (Render, Railway, load balancer): confia no primeiro salto para o IP real.
  // Sem isso, o rate limit veria todo mundo com o IP do proxy.
  app.set("trust proxy", 1);

  // Páginas renderizadas no servidor com EJS. Em produção o Express guarda os templates em cache.
  app.set("view engine", "ejs");
  app.set("views", viewsDir);
  // Funções disponíveis em todos os templates (regras de texto testadas em view-helpers.test.ts).
  Object.assign(app.locals, { formatBRL, statusView, failureMessage, summarize });
  // Versão dos arquivos estáticos (`/css/app.css?v=...`). CSS e JS ficam 1 h em cache no
  // navegador; como a versão muda a cada subida do servidor (ex.: um deploy), o navegador
  // baixa o arquivo novo em vez de usar o antigo do cache.
  app.locals.assetVersion = Date.now().toString(36);

  // Cabeçalhos de segurança. A CSP padrão do helmet só permite script e CSS do próprio site,
  // por isso as páginas não têm <script> nem style inline: tudo fica em /public.
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          // Desligado: em http://localhost faria o navegador buscar CSS/JS em https e quebrar.
          // Em produção o site já roda em HTTPS e o HSTS do helmet cobre o redirecionamento.
          upgradeInsecureRequests: null,
        },
      },
    }),
  );

  // Log de cada requisição, com id e tempo de resposta. O /health fica fora para não poluir.
  app.use(
    pinoHttp({
      logger: deps.logger,
      autoLogging: { ignore: (req) => req.url === "/health" },
    }),
  );

  app.use(express.json({ limit: BODY_LIMIT }));
  app.use(express.urlencoded({ extended: false, limit: BODY_LIMIT }));

  // Arquivos estáticos (logo, CSS e JS das páginas).
  app.use(express.static(publicDir, { maxAge: "1h", index: false }));

  app.use(createHealthRouter({ checkDatabase: deps.checkDatabase }));

  // Rate limit das duas portas de entrada da compra, com um contador compartilhado.
  const paymentLimiter = createPaymentRateLimit(
    deps.paymentRateLimit ?? DEFAULT_PAYMENT_RATE_LIMIT,
  );
  app.post(["/api/v1/payments", "/produtos/:slug/comprar"], paymentLimiter);

  // Monta as camadas: repository (banco) → service (regras) → routes (HTTP).
  // API e páginas usam os MESMOS services: a regra de negócio existe num lugar só.
  const productRepository = new ProductRepository(deps.prisma);
  const productService = new ProductService(productRepository);
  const paymentService = new PaymentService({
    payments: new PaymentRepository(deps.prisma),
    products: productRepository,
    gateway: deps.gateway,
    logger: deps.logger,
  });

  const api = express.Router();
  api.use(createProductRoutes(productService));
  api.use(createPaymentRoutes(paymentService));
  app.use("/api/v1", api);

  app.use(createPagesRoutes({ products: productService, payments: paymentService }));

  app.use(notFoundHandler);
  app.use(createErrorHandler(deps.logger));

  return app;
}
