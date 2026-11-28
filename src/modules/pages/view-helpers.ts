/**
 * Funções de apresentação usadas pelas páginas EJS.
 *
 * Ficam aqui, e não nos templates, para os templates terem só marcação e para
 * cada regra de texto ter teste unitário (tests/unit/pages/view-helpers.test.ts).
 * São registradas em `app.locals`, então qualquer view pode chamá-las.
 */
import type { PaymentEventSource, PaymentStatus } from "../../generated/prisma/enums.js";

export { formatBRL } from "../../lib/money.js";

/** Tom visual do status. Vira a classe CSS `badge--<tom>`. */
export type StatusTone = "pending" | "success" | "danger" | "neutral" | "info";

export interface StatusView {
  /** Texto curto do selo (nunca só cor: acessibilidade, spec FR-009). */
  label: string;
  tone: StatusTone;
  /** Frase que explica ao comprador o que o status significa e o que fazer. */
  message: string;
}

const STATUS_VIEWS: Readonly<Record<PaymentStatus, StatusView>> = {
  PENDING: {
    label: "Pendente",
    tone: "pending",
    message: "Aguardando o pagamento. Esta página se atualiza sozinha.",
  },
  APPROVED: {
    label: "Aprovado",
    tone: "success",
    message: "Pagamento aprovado. Obrigado pela compra!",
  },
  DECLINED: {
    label: "Recusado",
    tone: "danger",
    message: "O pagamento foi recusado. Você pode tentar novamente.",
  },
  FAILED: {
    label: "Falhou",
    tone: "danger",
    message: "Não conseguimos gerar a cobrança. Você pode tentar novamente.",
  },
  CANCELLED: {
    label: "Cancelado",
    tone: "neutral",
    message: "Este pagamento foi cancelado.",
  },
  EXPIRED: {
    label: "Expirado",
    tone: "neutral",
    message: "O prazo para pagar este Pix acabou. Gere uma nova cobrança.",
  },
  REFUNDED: {
    label: "Reembolsado",
    tone: "info",
    message: "O valor desta compra foi devolvido.",
  },
};

export function statusView(status: PaymentStatus): StatusView {
  return STATUS_VIEWS[status];
}

/** Motivos gravados em `Payment.failureReason` → explicação para o comprador. */
const FAILURE_MESSAGES: Readonly<Record<string, string>> = {
  gateway_unavailable: "O serviço de pagamento estava indisponível no momento da compra.",
  gateway_timeout: "O serviço de pagamento demorou demais para responder.",
  gateway_rate_limited: "Houve muitas cobranças em pouco tempo. Aguarde um minuto.",
  invalid_amount: "O serviço de pagamento recusou o valor desta compra.",
};

const GENERIC_FAILURE = "Não foi possível concluir a cobrança.";

export function failureMessage(reason: string | null): string {
  return (reason && FAILURE_MESSAGES[reason]) ?? GENERIC_FAILURE;
}

const EVENT_SOURCE_LABELS: Readonly<Record<PaymentEventSource, string>> = {
  API: "API",
  WEBHOOK: "Webhook",
  POLL: "Consulta",
  MANUAL: "Manual",
  SIMULATOR: "Simulador",
};

export function eventSourceLabel(event: {
  fromStatus: PaymentStatus | null;
  source: PaymentEventSource;
}): string {
  return event.fromStatus === null ? "Criação" : EVENT_SOURCE_LABELS[event.source];
}

/**
 * Avisos depois de uma ação na página do pagamento (POST → 303 → GET com `?aviso=`).
 * Só códigos desta lista viram texto; qualquer outro valor da URL é ignorado, então
 * nada digitado na barra de endereço aparece na página.
 */
const PAYMENT_NOTICES: Readonly<Record<string, string>> = {
  "status-atualizado": "Consultamos o serviço de pagamento e o status foi atualizado.",
  "status-confirmado": "Consultamos o serviço de pagamento. O status continua o mesmo.",
  "pagamento-cancelado": "Pagamento cancelado. O código Pix deixou de valer.",
  "simulacao-aplicada": "Simulação aplicada. Nenhum dinheiro foi movimentado.",
};

export type PaymentNoticeCode = keyof typeof PAYMENT_NOTICES;

export function paymentNotice(code: unknown): string | null {
  if (typeof code !== "string" || !Object.hasOwn(PAYMENT_NOTICES, code)) return null;
  return PAYMENT_NOTICES[code] ?? null;
}

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

export function formatDateTime(value: string | Date): string {
  return DATE_TIME_FORMATTER.format(typeof value === "string" ? new Date(value) : value);
}

/**
 * Resume um texto para o card da vitrine, cortando no fim de uma palavra.
 * O resultado (com "…") nunca passa de `max` caracteres.
 */
export function summarize(text: string, max = 140): string {
  if (text.length <= max) return text;

  const cut = text.slice(0, max - 1); // reserva 1 caractere para "…"
  const lastSpace = cut.lastIndexOf(" ");
  // Sem espaço (palavra gigante): corta no limite mesmo.
  const base = lastSpace > 0 ? cut.slice(0, lastSpace) : cut;
  return `${base.trimEnd()}…`;
}
