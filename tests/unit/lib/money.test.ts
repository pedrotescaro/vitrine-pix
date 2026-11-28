import { describe, expect, it } from "vitest";
import { centsToDecimal, decimalToCents, formatBRL } from "../../../src/lib/money.js";

describe("centsToDecimal", () => {
  it.each([
    [3990, 39.9],
    [100, 1],
    [1, 0.01],
    [0, 0],
    [1_000_000, 10_000],
  ])("%i centavos viram %d", (cents, decimal) => {
    expect(centsToDecimal(cents)).toBe(decimal);
  });

  it.each([1.5, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    "recusa %d (não é centavo válido)",
    (value) => {
      expect(() => centsToDecimal(value)).toThrow(RangeError);
    },
  );
});

describe("decimalToCents", () => {
  it.each([
    [39.9, 3990],
    [1, 100],
    [0.01, 1],
    // Casos clássicos de erro de ponto flutuante: 0.1 + 0.2 = 0.30000000000000004
    [0.1 + 0.2, 30],
    [19.99, 1999],
    [1.005, 101],
  ])("%d vira %i centavos", (decimal, cents) => {
    expect(decimalToCents(decimal)).toBe(cents);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -0.01])(
    "recusa %d",
    (value) => {
      expect(() => decimalToCents(value)).toThrow(RangeError);
    },
  );

  it("ida e volta não perde valor", () => {
    for (const cents of [1, 99, 100, 1999, 3990, 999_999]) {
      expect(decimalToCents(centsToDecimal(cents))).toBe(cents);
    }
  });
});

describe("formatBRL", () => {
  // O Intl usa espaço não separável (U+00A0) entre "R$" e o número; normalizamos para comparar.
  const normalize = (text: string) => text.replace(/\s/g, " ");

  it.each([
    [3990, "R$ 39,90"],
    [100, "R$ 1,00"],
    [1_000_000, "R$ 10.000,00"],
  ])("%i centavos aparecem como %s", (cents, expected) => {
    expect(normalize(formatBRL(cents))).toBe(expected);
  });
});
