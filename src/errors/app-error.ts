/**
 * Erro de domínio com tudo o que a API precisa para responder.
 *
 * Qualquer camada (service, repository, gateway) pode lançar um `AppError`.
 * O `errorHandler` transforma em resposta HTTP no formato único:
 * `{ "error": { "code", "message", "details" } }` (contracts/http-api.md).
 */
export class AppError extends Error {
  constructor(
    /** Status HTTP da resposta. */
    readonly status: number,
    /** Código estável, em inglês snake_case, para o front e para testes. */
    readonly code: string,
    /** Mensagem amigável em português, que pode ser mostrada ao usuário. */
    message: string,
    /** Informação extra opcional (ex.: campos inválidos). Nunca dados sensíveis. */
    readonly details: unknown[] = [],
  ) {
    super(message);
    this.name = "AppError";
  }
}

/** Atalhos para os erros mais comuns, para não repetir status e código pelo código. */
export const errors = {
  notFound: (code = "not_found", message = "Recurso não encontrado.") =>
    new AppError(404, code, message),

  badRequest: (code: string, message: string, details: unknown[] = []) =>
    new AppError(400, code, message, details),

  conflict: (code: string, message: string, details: unknown[] = []) =>
    new AppError(409, code, message, details),
};
