/**
 * Limite de tentativas de compra por IP (rate limit).
 *
 * Por quê: cada compra chama o gateway, que aceita só 120 requisições por minuto
 * POR IP DO SERVIDOR, ou seja, para todos os nossos clientes juntos. Sem limite,
 * um único usuário (ou robô) clicando sem parar esgotaria a cota de todo mundo.
 *
 * Aplicado em `POST /api/v1/payments` e `POST /produtos/:slug/comprar`, com o mesmo
 * contador: as duas portas levam à mesma operação.
 *
 * O contador fica na memória do processo (store padrão). Com várias instâncias do app,
 * o certo seria um store compartilhado (Redis); para este projeto, uma instância basta.
 */
import type { Request, RequestHandler } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { AppError } from "../errors/app-error.js";
import { normalizeEmail } from "../modules/auth/auth.schemas.js";

export interface RateLimitOptions {
  /** Janela de tempo, em ms. */
  windowMs: number;
  /** Máximo de requisições por IP dentro da janela. */
  limit: number;
}

/** Padrão: 10 compras por minuto por IP. Folga para uso real, freio para abuso. */
export const DEFAULT_PAYMENT_RATE_LIMIT: RateLimitOptions = { windowMs: 60_000, limit: 10 };

export function createPaymentRateLimit(options: RateLimitOptions): RequestHandler {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    // Cabeçalhos padrão IETF (`RateLimit`, `RateLimit-Policy`), o mesmo formato do gateway.
    standardHeaders: "draft-8",
    legacyHeaders: false,
    // Em vez da resposta própria da biblioteca, passa um AppError para o errorHandler.
    // Assim a API recebe o JSON padrão e o navegador recebe a página de erro.
    handler: (_req, _res, next) => {
      next(
        new AppError(
          429,
          "too_many_requests",
          "Muitas tentativas em pouco tempo. Aguarde um minuto e tente de novo.",
        ),
      );
    },
  });
}

function authIp(req: Request): string {
  return ipKeyGenerator(req.ip ?? req.socket.remoteAddress ?? "unknown");
}

export function createAuthLimiters() {
  const options = {
    windowMs: 15 * 60_000,
    limit: 5,
    standardHeaders: "draft-8" as const,
    legacyHeaders: false,
    handler: ((_req, _res, next) => {
      next(
        new AppError(
          429,
          "rate_limited",
          "Muitas tentativas. Aguarde alguns minutos e tente novamente.",
        ),
      );
    }) satisfies RequestHandler,
  };
  return {
    register: rateLimit({ ...options, keyGenerator: authIp }),
    login: rateLimit({
      ...options,
      skipSuccessfulRequests: true,
      requestWasSuccessful: (_req, res) => res.statusCode !== 401,
      keyGenerator: (req) => {
        const body = req.body as { email?: unknown } | undefined;
        const email = typeof body?.email === "string" ? normalizeEmail(body.email) : "";
        return `${authIp(req)}|${email.length <= 254 ? email : ""}`;
      },
    }),
  };
}

export type AuthLimiters = ReturnType<typeof createAuthLimiters>;

/** Uma verificação do mesmo pagamento por conta a cada 10 segundos (spec 003, RF-009). */
export const DEFAULT_REFRESH_RATE_LIMIT: RateLimitOptions = { windowMs: 10_000, limit: 1 };

/**
 * Respostas que não chegam ao gateway e por isso não gastam a cota: id inválido (400),
 * sem sessão (401), CSRF (403), pagamento invisível (404) e tipo de conteúdo (415).
 */
const UNCOUNTED_STATUSES = new Set([400, 401, 403, 404, 415]);

/**
 * Limite do "Atualizar status", com chave conta + pagamento.
 *
 * O mesmo limitador é ligado na API e no formulário da página, então alternar entre os
 * dois não contorna a regra. A chave não usa IP: pessoas atrás do mesmo endereço não se
 * bloqueiam. Fica depois das guardas de sessão, JSON e CSRF.
 */
export function createRefreshRateLimit(options: RateLimitOptions): RequestHandler {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (req, res) =>
      `${res.locals.currentUser?.id ?? "anonimo"}:${String(req.params.id ?? "")}`,
    skipFailedRequests: true,
    requestWasSuccessful: (_req, res) => !UNCOUNTED_STATUSES.has(res.statusCode),
    handler: (_req, _res, next) => {
      next(
        new AppError(
          429,
          "rate_limited",
          "Muitas tentativas em pouco tempo. Aguarde dez segundos antes de verificar de novo.",
        ),
      );
    },
  });
}
