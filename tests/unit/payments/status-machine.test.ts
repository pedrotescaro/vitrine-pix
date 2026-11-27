import { describe, expect, it } from "vitest";
import { AppError } from "../../../src/errors/app-error.js";
import { PaymentStatus } from "../../../src/generated/prisma/enums.js";
import {
  assertTransition,
  canTransition,
  isFinal,
  isSettled,
} from "../../../src/modules/payments/status-machine.js";

const { PENDING, APPROVED, DECLINED, FAILED, CANCELLED, EXPIRED, REFUNDED } = PaymentStatus;
const ALL = Object.values(PaymentStatus);

/** Única fonte da verdade do teste: as transições de data-model.md. */
const ALLOWED = new Set([
  `${PENDING}->${APPROVED}`,
  `${PENDING}->${DECLINED}`,
  `${PENDING}->${FAILED}`,
  `${PENDING}->${CANCELLED}`,
  `${PENDING}->${EXPIRED}`,
  `${APPROVED}->${REFUNDED}`,
]);

// Matriz completa 7×7 = 49 combinações.
const matrix = ALL.flatMap((from) =>
  ALL.map((to) => ({ from, to, allowed: ALLOWED.has(`${from}->${to}`) })),
);

describe("canTransition (matriz 7×7)", () => {
  it("cobre as 49 combinações", () => {
    expect(matrix).toHaveLength(49);
  });

  it.each(matrix)("$from → $to: permitido = $allowed", ({ from, to, allowed }) => {
    expect(canTransition(from, to)).toBe(allowed);
  });
});

describe("assertTransition", () => {
  it("não lança para transição permitida", () => {
    expect(() => assertTransition(PENDING, APPROVED)).not.toThrow();
  });

  it("lança 409 invalid_status_transition com from e to nos detalhes", () => {
    try {
      assertTransition(APPROVED, PENDING);
      expect.unreachable("deveria ter lançado");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect(error).toMatchObject({
        status: 409,
        code: "invalid_status_transition",
        details: [{ from: APPROVED, to: PENDING }],
      });
    }
  });

  it("trata o mesmo status como transição inválida (quem chama deve ignorar antes)", () => {
    expect(() => assertTransition(PENDING, PENDING)).toThrow(AppError);
  });
});

describe("isFinal", () => {
  it.each([
    [PENDING, false],
    [APPROVED, false], // ainda pode virar REFUNDED
    [DECLINED, true],
    [FAILED, true],
    [CANCELLED, true],
    [EXPIRED, true],
    [REFUNDED, true],
  ])("%s → %s", (status, expected) => {
    expect(isFinal(status)).toBe(expected);
  });
});

describe("isSettled (o comprador já tem uma resposta; o polling pode parar)", () => {
  it.each(ALL.map((status) => [status, status !== PENDING] as const))(
    "%s → %s",
    (status, expected) => {
      expect(isSettled(status)).toBe(expected);
    },
  );
});
