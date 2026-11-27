/**
 * Dinheiro: centavos (inteiro) em todo o sistema, decimal só na borda com o gateway.
 *
 * Por que centavos? Número decimal em ponto flutuante não representa todo valor exato
 * (0.1 + 0.2 = 0.30000000000000004). Somar e comparar inteiros é sempre exato.
 * A conversão para decimal acontece só no adapter do gateway, que exige `39.9`.
 */

/** Garante que o valor é um número de centavos válido (inteiro, finito e >= 0). */
function assertCents(cents: number): void {
  if (!Number.isSafeInteger(cents) || cents < 0) {
    throw new RangeError(`Valor em centavos inválido: ${cents}`);
  }
}

/** 3990 → 39.9 */
export function centsToDecimal(cents: number): number {
  assertCents(cents);
  return cents / 100;
}

/**
 * 39.9 → 3990. Usa `Math.round` para absorver o erro de ponto flutuante
 * (ex.: 19.99 * 100 = 1998.9999999999998, que arredonda para 1999).
 */
export function decimalToCents(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`Valor decimal inválido: ${value}`);
  }
  // Number.EPSILON corrige casos como 1.005 * 100 = 100.49999999999999.
  return Math.round((value + Number.EPSILON) * 100);
}

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** 3990 → "R$ 39,90" (com espaço não separável, como o Intl gera). */
export function formatBRL(cents: number): string {
  return brl.format(centsToDecimal(cents));
}
