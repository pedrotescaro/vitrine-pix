/**
 * Erros do gateway traduzidos para erros do nosso domínio.
 *
 * O adapter nunca deixa escapar um erro cru de HTTP (com URL, cabeçalho ou corpo da
 * resposta). Ele classifica a falha em um `kind`, e cada `kind` tem status HTTP,
 * código e mensagem fixos (contracts/http-api.md). Assim o cliente recebe uma
 * mensagem amigável e nada sensível vaza.
 */
import { AppError } from "../errors/app-error.js";

export type GatewayErrorKind =
  "unavailable" | "invalid_amount" | "rate_limited" | "timeout" | "bad_request";

const KINDS: Record<GatewayErrorKind, { status: number; code: string; message: string }> = {
  unavailable: {
    status: 502,
    code: "gateway_unavailable",
    message: "Não foi possível gerar a cobrança agora. Tente novamente em instantes.",
  },
  invalid_amount: {
    status: 400,
    code: "invalid_amount",
    message: "O gateway recusou o valor desta compra.",
  },
  rate_limited: {
    status: 503,
    code: "gateway_rate_limited",
    message: "Muitas cobranças em pouco tempo. Aguarde um minuto e tente de novo.",
  },
  timeout: {
    status: 504,
    code: "gateway_timeout",
    message: "O gateway demorou demais para responder. Tente novamente em instantes.",
  },
  // Nosso pedido saiu errado (bug nosso ou resposta inesperada): para o cliente é erro interno.
  bad_request: {
    status: 500,
    code: "internal_error",
    message: "Algo deu errado do nosso lado. Tente novamente em instantes.",
  },
};

/**
 * Mensagens para ações sobre um pagamento que já existe (atualizar, cancelar, simular).
 * Nesses casos nada foi gravado, e o texto da criação ("gerar a cobrança") confundiria.
 */
const ACTION_MESSAGES: Partial<Record<GatewayErrorKind, string>> = {
  unavailable:
    "O serviço de pagamento está indisponível agora. Nada foi alterado; tente de novo em instantes.",
  rate_limited:
    "O serviço de pagamento recebeu muitas requisições. Nada foi alterado; aguarde um minuto.",
  timeout:
    "O serviço de pagamento demorou demais para responder. Nada foi alterado; tente de novo.",
};

/** Informação técnica para log. Nunca vai para a resposta HTTP. */
export interface GatewayErrorMeta {
  /** Status HTTP devolvido pelo gateway, se houve resposta. */
  httpStatus?: number;
  /** Código de erro do gateway (ex.: "invalid_token"). */
  gatewayCode?: string;
}

export class GatewayError extends AppError {
  constructor(
    readonly kind: GatewayErrorKind,
    details: unknown[] = [],
    readonly meta: GatewayErrorMeta = {},
    message: string = KINDS[kind].message,
  ) {
    const { status, code } = KINDS[kind];
    super(status, code, message, details);
    this.name = "GatewayError";
  }

  /** Mesmo erro, com a mensagem de uma ação sobre pagamento existente. */
  duringAction(): GatewayError {
    const message = ACTION_MESSAGES[this.kind] ?? this.message;
    return new GatewayError(this.kind, this.details, this.meta, message);
  }

  /** Mesmo erro, com detalhes extras para o cliente (ex.: o id do pagamento que falhou). */
  withDetails(details: unknown[]): GatewayError {
    return new GatewayError(this.kind, details, this.meta);
  }
}
