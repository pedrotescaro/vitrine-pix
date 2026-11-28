/**
 * Tratador central de erros: o último middleware do Express.
 *
 * Toda falha da aplicação termina aqui, em duas etapas:
 *   1. classificar: transformar qualquer erro em { status, code, message, details };
 *   2. responder no formato que o cliente entende:
 *      - API (/api/...) e clientes que pedem JSON → `{ "error": { code, message, details } }`
 *        (spec FR-018);
 *      - navegador pedindo uma página → página de erro HTML (src/views/pages/error.ejs).
 *
 * No Express 5, erros lançados em handlers `async` chegam aqui sozinhos,
 * sem precisar de try/catch ou wrapper.
 */
import type { ErrorRequestHandler, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError } from "../errors/app-error.js";
import type { Logger } from "../lib/logger.js";

/** Resposta de erro já classificada, independente do formato de saída. */
interface ErrorResponse {
  status: number;
  code: string;
  message: string;
  details: unknown[];
}

/** Título da página de erro por status HTTP (a mensagem detalhada vem do erro). */
const PAGE_TITLES: Readonly<Record<number, string>> = {
  400: "Requisição inválida",
  403: "Formulário inválido",
  404: "Página não encontrada",
  409: "Ação não permitida",
  413: "Requisição grande demais",
  429: "Muitas tentativas",
  502: "Serviço de pagamento indisponível",
  503: "Serviço de pagamento indisponível",
  504: "Serviço de pagamento indisponível",
};

/** Ações da página do pagamento: o erro oferece voltar ao detalhe daquele pagamento. */
const PAYMENT_ACTION_PATH =
  /^\/pagamentos\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/(?:atualizar|cancelar|simular)$/i;

/** Link de retorno seguro: só um caminho montado aqui, nunca um valor vindo da requisição. */
function backLinkFor(req: Request): string | null {
  const id = PAYMENT_ACTION_PATH.exec(req.path)?.[1];
  return id ? `/pagamentos/${id.toLowerCase()}` : null;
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

/** Etapa 1: qualquer erro → resposta classificada. Erros inesperados viram 500 genérico. */
function classify(error: unknown, log: Logger): ErrorResponse {
  if (error instanceof AppError) {
    // Erros 5xx de domínio (ex.: gateway fora do ar) merecem log de aviso.
    if (error.status >= 500) log.warn({ code: error.code }, error.message);
    return {
      status: error.status,
      code: error.code,
      message: error.message,
      details: error.details,
    };
  }

  if (error instanceof ZodError) {
    return {
      status: 400,
      code: "validation_error",
      message: "Dados inválidos.",
      details: error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    };
  }

  const parserError = bodyParserErrorType(error);
  if (parserError === "entity.parse.failed") {
    return {
      status: 400,
      code: "invalid_request",
      message: "O corpo da requisição não é um JSON válido.",
      details: [],
    };
  }
  if (parserError === "entity.too.large") {
    return {
      status: 413,
      code: "payload_too_large",
      message: "O corpo da requisição é grande demais.",
      details: [],
    };
  }
  if (parserError === "charset.unsupported" || parserError === "encoding.unsupported") {
    return {
      status: 415,
      code: "unsupported_media_type",
      message: "A codificação do corpo da requisição não é aceita.",
      details: [],
    };
  }

  // Erro inesperado: log completo para nós, mensagem genérica para o cliente.
  log.error({ err: error }, "erro inesperado");
  return {
    status: 500,
    code: "internal_error",
    message: "Algo deu errado do nosso lado. Tente novamente em instantes.",
    details: [],
  };
}

/**
 * O cliente quer uma página? Só fora da API e do /health, e só se o `Accept` preferir
 * HTML a JSON (navegadores mandam `text/html`; curl, fetch e testes, não).
 */
function wantsHtml(req: Request): boolean {
  const isApi = req.originalUrl.startsWith("/api/") || req.path === "/health";
  return !isApi && req.accepts(["json", "html"]) === "html";
}

function sendJson(res: Response, { status, code, message, details }: ErrorResponse) {
  res.status(status).json({ error: { code, message, details } });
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

    const log = req.log ?? logger;
    const response = classify(error, log);

    if (!wantsHtml(req)) {
      sendJson(res, response);
      return;
    }

    res.status(response.status);
    res.render(
      "pages/error",
      {
        pageTitle: PAGE_TITLES[response.status] ?? "Algo deu errado",
        status: response.status,
        message: response.message,
        backUrl: backLinkFor(req),
      },
      (renderError: Error | null, html?: string) => {
        if (renderError) {
          // Se nem a página de erro renderiza, ao menos responde em JSON.
          log.error({ err: renderError }, "falha ao renderizar a página de erro");
          sendJson(res, response);
          return;
        }
        res.send(html);
      },
    );
  };
}
