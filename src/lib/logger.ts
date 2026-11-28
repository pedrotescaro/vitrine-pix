/**
 * Logger estruturado (pino).
 *
 * - Em produção e no Docker: JSON puro, uma linha por evento (fácil de buscar e agregar).
 * - Em desenvolvimento: formatado e colorido com pino-pretty.
 * - Sempre: campos sensíveis são trocados por "[REDACTED]" antes de sair (spec FR-019).
 */
import { pino, type Logger } from "pino";

export type { Logger };

/** Caminhos que nunca podem aparecer no log. `*` cobre qualquer chave naquele nível. */
export const REDACTED_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  // Assinatura HMAC do webhook: não é o segredo, mas não tem por que ficar em log.
  'req.headers["x-signature"]',
  "req.body.password",
  "req.body.passwordHash",
  "req.body._csrf",
  "err.body",
  'res.headers["set-cookie"]',
  "*.token",
  "*.password",
  "*.passwordHash",
  "password",
  "passwordHash",
  "*.secret",
  "*.authorization",
  "*.customerEmail",
];

export interface LoggerOptions {
  level: string;
  /** Pede saída legível no terminal (só em desenvolvimento). */
  pretty: boolean;
}

/**
 * O pino-pretty é dependência de desenvolvimento: não existe na imagem Docker.
 * Se ele não estiver instalado, caímos para JSON em vez de derrubar o processo.
 */
function isPinoPrettyInstalled(): boolean {
  try {
    import.meta.resolve("pino-pretty");
    return true;
  } catch {
    return false;
  }
}

export function createLogger({ level, pretty }: LoggerOptions): Logger {
  const usePretty = pretty && isPinoPrettyInstalled();

  return pino({
    level,
    redact: { paths: REDACTED_PATHS, censor: "[REDACTED]" },
    ...(usePretty && {
      transport: {
        target: "pino-pretty",
        options: { colorize: true, translateTime: "HH:MM:ss", ignore: "pid,hostname" },
      },
    }),
  });
}
