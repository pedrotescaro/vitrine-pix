/**
 * Máquina de estados do pagamento.
 *
 * O staging do gateway aceita qualquer mudança de status (até aprovar um pagamento
 * cancelado). Por isso a regra do que pode mudar para o quê mora aqui, no nosso
 * back-end, e todo lugar que muda status passa por estas funções
 * (constituição, princípio I; specs/001-checkout-pix/data-model.md).
 *
 *   PENDING ──► APPROVED ──► REFUNDED
 *      ├──► DECLINED | FAILED | CANCELLED | EXPIRED   (finais)
 */
import { errors } from "../../errors/app-error.js";
import { PaymentStatus } from "../../generated/prisma/enums.js";

/** Para cada status, os status para os quais ele pode ir. Lista vazia = status final. */
const TRANSITIONS: Readonly<Record<PaymentStatus, readonly PaymentStatus[]>> = {
  PENDING: [
    PaymentStatus.APPROVED,
    PaymentStatus.DECLINED,
    PaymentStatus.FAILED,
    PaymentStatus.CANCELLED,
    PaymentStatus.EXPIRED,
  ],
  APPROVED: [PaymentStatus.REFUNDED],
  DECLINED: [],
  FAILED: [],
  CANCELLED: [],
  EXPIRED: [],
  REFUNDED: [],
};

/**
 * Diz se `from → to` é permitido. O mesmo status (PENDING → PENDING) não é transição:
 * quem chama deve comparar antes e simplesmente não fazer nada.
 */
export function canTransition(from: PaymentStatus, to: PaymentStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** Lança 409 `invalid_status_transition` se a mudança não for permitida. */
export function assertTransition(from: PaymentStatus, to: PaymentStatus): void {
  if (!canTransition(from, to)) {
    throw errors.conflict(
      "invalid_status_transition",
      `Não é possível mudar o pagamento de ${from} para ${to}.`,
      [{ from, to }],
    );
  }
}

/** Status final: não sai mais dele (DECLINED, FAILED, CANCELLED, EXPIRED, REFUNDED). */
export function isFinal(status: PaymentStatus): boolean {
  return TRANSITIONS[status].length === 0;
}

/**
 * O comprador já tem uma resposta: qualquer status diferente de PENDING.
 * APPROVED não é final (pode virar REFUNDED), mas a compra está resolvida, então a
 * página de status pode parar de consultar. Usado no campo `isSettled` da API.
 */
export function isSettled(status: PaymentStatus): boolean {
  return status !== PaymentStatus.PENDING;
}
