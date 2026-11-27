/**
 * Tratador central de erros: o último middleware do Express.
 *
 * Toda falha da aplicação termina aqui e sai no mesmo formato
 * `{ "error": { "code", "message", "details" } }`. Assim o front e os testes
 * sempre sabem o que esperar (spec FR-018).
 *
 * No Express 5, erros lançados em handlers `async` chegam aqui sozinhos,
 * sem precisar de try/catch ou wrapper.
 */
import type { ErrorRequestHandler, Response } from "express";
import { ZodError } from "zod";
import { AppError } from "../errors/app-error.js";
import type { Logger } from "../lib/logger.js";

interface ErrorBody {
  error: { code: string; message: string; details: unknown[] };
}

function send(res: Response, status: number, body: ErrorBody["error"]) {
  res.status(status).json({ error: body } satisfies ErrorBody);
}

/**
 * Erros do `express.json()` (body-parser) carregam um `type` que diz o que houve.
 * Ex.: "entity.parse.failed" (JSON quebrado) e "entity.too.large" (corpo grande demais).
 */
function bodyParserErrorType(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "type" in error) {
    return typeof error.type === "string" ? error.type : undefined;
  }
  return undefined;
}

export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  // Express identifica o tratador de erro pela assinatura com 4 parâmetros,
  // por isso `_next` precisa existir mesmo sem uso.
  return (error: unknown, req, res, _next) => {
    // Se a resposta já começou a ser enviada, não dá para trocar o status.
    if (res.headersSent) {
      req.socket.destroy();
      return;
    }

    if (error instanceof AppError) {
      // Erros 5xx de domínio (ex.: gateway fora do ar) merecem log de aviso.
      if (error.status >= 500) {
        (req.log ?? logger).warn({ code: error.code }, error.message);
      }
      return send(res, error.status, {
        code: error.code,
        message: error.message,
        details: error.details,
      });
    }

    if (error instanceof ZodError) {
      return send(res, 400, {
        code: "validation_error",
        message: "Dados inválidos.",
        details: error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    const parserError = bodyParserErrorType(error);
    if (parserError === "entity.parse.failed") {
      return send(res, 400, {
        code: "invalid_request",
        message: "O corpo da requisição não é um JSON válido.",
        details: [],
      });
    }
    if (parserError === "entity.too.large") {
      return send(res, 413, {
        code: "payload_too_large",
        message: "O corpo da requisição é grande demais.",
        details: [],
      });
    }

    // Erro inesperado: log completo para nós, mensagem genérica para o cliente.
    (req.log ?? logger).error({ err: error }, "erro inesperado");
    return send(res, 500, {
      code: "internal_error",
      message: "Algo deu errado do nosso lado. Tente novamente em instantes.",
      details: [],
    });
  };
}
