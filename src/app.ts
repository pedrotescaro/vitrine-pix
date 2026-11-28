/**
 * Monta a aplicação Express (sem abrir porta).
 *
 * `createApp` recebe as dependências prontas (logger, banco, sessão e gateway de pagamento).
 * Isso é injeção de dependência: nos testes passamos versões falsas e testamos o app
 * inteiro com Supertest, sem banco e sem rede. Quem cria as dependências reais e chama
 * `listen` é o `server.ts`.
 *
 * Ordem dos middlewares (importa, porque o Express executa de cima para baixo):
 *   segurança → log → webhook (corpo bruto) → corpo → estáticos/health → sessão → conta →
 *   limites → rotas → erros
 */
import { fileURLToPath } from "node:url";
import cookieParser from "cookie-parser";
import express, { type Express } from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import type { PaymentGateway } from "./gateways/payment-gateway.js";
import type { Logger } from "./lib/logger.js";
import type { PrismaClient } from "./lib/prisma.js";
import { loadCurrentUser } from "./middlewares/auth.js";
import { createCsrfProtection } from "./middlewares/csrf.js";
import { createErrorHandler } from "./middlewares/error-handler.js";
import { notFoundHandler } from "./middlewares/not-found.js";
import {
  createAuthLimiters,
  createPaymentRateLimit,
  createRefreshRateLimit,
  DEFAULT_PAYMENT_RATE_LIMIT,
  DEFAULT_REFRESH_RATE_LIMIT,
  type RateLimitOptions,
} from "./middlewares/rate-limit.js";
import { AuthRepository } from "./modules/auth/auth.repository.js";
import { createAuthApiRoutes, createAuthPagesRoutes } from "./modules/auth/auth.routes.js";
import { AuthService } from "./modules/auth/auth.service.js";
import { createSessionMiddleware, type SessionDependencies } from "./modules/auth/session.js";
import { createHealthRouter } from "./modules/health/health.routes.js";
import { createDocsRoutes } from "./modules/docs/routes.js";
import { createPagesRoutes } from "./modules/pages/pages.routes.js";
import {
  eventSourceLabel,
  failureMessage,
  formatBRL,
  formatDateTime,
  statusView,
  summarize,
} from "./modules/pages/view-helpers.js";
import { PaymentRepository } from "./modules/payments/payment.repository.js";
import { createPaymentRoutes } from "./modules/payments/payment.routes.js";
import { PaymentService } from "./modules/payments/payment.service.js";
import { ProductRepository } from "./modules/products/product.repository.js";
import { createProductRoutes } from "./modules/products/product.routes.js";
import { ProductService } from "./modules/products/product.service.js";
import { WebhookRepository } from "./modules/webhooks/repository.js";
import { createWebhookRoutes } from "./modules/webhooks/routes.js";
import { WebhookService } from "./modules/webhooks/service.js";

export interface AppDependencies {
  logger: Logger;
  /** Verifica se o banco responde (usado pelo /health). */
  checkDatabase: () => Promise<void>;
  prisma: PrismaClient;
  /** Qualquer implementação de PaymentGateway (hoje, a Juntos Se Faz). */
  gateway: PaymentGateway;
  session: SessionDependencies;
  trustProxyHops?: number;
  /** Limite de compras por IP. Padrão: DEFAULT_PAYMENT_RATE_LIMIT (10 por minuto). */
  paymentRateLimit?: RateLimitOptions;
  /** Limite de "Atualizar status". Padrão: DEFAULT_REFRESH_RATE_LIMIT (1 a cada 10 s). */
  refreshRateLimit?: RateLimitOptions;
  /** Segredo do HMAC do webhook (`WEBHOOK_SECRET`). Só existe no servidor. */
  webhookSecret: string;
  /** Monta as rotas do modo demonstração (`ENABLE_SIMULATOR`). Padrão: desligado. */
  enableSimulator?: boolean;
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
  // Só aceita cabeçalhos encaminhados quando o ambiente declara sua topologia de proxy.
  app.set("trust proxy", deps.trustProxyHops ?? 0);

  // Páginas renderizadas no servidor com EJS. Em produção o Express guarda os templates em cache.
  app.set("view engine", "ejs");
  app.set("views", viewsDir);
  // Funções disponíveis em todos os templates (regras de texto testadas em view-helpers.test.ts).
  Object.assign(app.locals, {
    eventSourceLabel,
    failureMessage,
    formatBRL,
    formatDateTime,
    statusView,
    summarize,
  });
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

  // Webhook ANTES do express.json(): a assinatura precisa dos bytes brutos (raw-body.ts).
  // Não passa por sessão nem CSRF; a autenticação é o HMAC.
  const webhookService = new WebhookService({
    deliveries: new WebhookRepository(deps.prisma),
    secret: deps.webhookSecret,
    logger: deps.logger,
  });
  app.use("/api/v1", createWebhookRoutes(webhookService));

  app.use(express.json({ limit: BODY_LIMIT }));
  app.use(express.urlencoded({ extended: false, limit: BODY_LIMIT }));

  // Arquivos estáticos (logo, CSS e JS das páginas).
  app.use(express.static(publicDir, { maxAge: "1h", index: false }));

  app.use(createHealthRouter({ checkDatabase: deps.checkDatabase }));
  // Documentação pública da API, antes da sessão: abrir /docs não cria cookie.
  app.use(createDocsRoutes());
  app.use(createSessionMiddleware(deps.session));
  const auth = new AuthService(new AuthRepository(deps.prisma));
  const authLimits = createAuthLimiters();
  app.use(loadCurrentUser(auth));

  // Rate limits compartilhados entre API e páginas: as duas portas levam à mesma operação.
  const limiters = {
    purchase: createPaymentRateLimit(deps.paymentRateLimit ?? DEFAULT_PAYMENT_RATE_LIMIT),
    refresh: createRefreshRateLimit(deps.refreshRateLimit ?? DEFAULT_REFRESH_RATE_LIMIT),
  };
  const enableSimulator = deps.enableSimulator ?? false;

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
  api.use("/auth", createAuthApiRoutes(auth, authLimits));
  api.use(createProductRoutes(productService));
  api.use(createPaymentRoutes(paymentService, limiters, { enableSimulator }));
  api.use(notFoundHandler);
  app.use("/api/v1", api);

  const csrf = createCsrfProtection(deps.session.secret, deps.session.secureCookies);
  const pages = express.Router();
  pages.use(cookieParser(), (req, res, next) => {
    if (res.locals.currentUser) csrf.prepareToken(req, res);
    next();
  });
  pages.use(createAuthPagesRoutes(auth, authLimits, csrf));
  pages.use(
    createPagesRoutes(
      { products: productService, payments: paymentService, enableSimulator },
      csrf,
      limiters,
    ),
  );
  app.use(pages);

  app.use(notFoundHandler);
  app.use(createErrorHandler(deps.logger));

  return app;
}
