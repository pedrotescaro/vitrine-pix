/**
 * Assinatura do webhook (contrato local, docs/DECISIONS.md).
 *
 * `x-signature` = HMAC SHA-256 hexadecimal dos BYTES BRUTOS do corpo, com `WEBHOOK_SECRET`.
 * A assinatura vale para os bytes, não para o objeto: reformatar o JSON muda o resultado.
 * Por isso a rota recebe o corpo cru (express.raw) e só depois converte para JSON.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const SIGNATURE_HEADER = "x-signature";

/** 32 bytes em hexadecimal, sem prefixo nem espaços. */
const SIGNATURE_FORMAT = /^[0-9a-f]{64}$/i;

export function computeSignature(body: Buffer, secret: string): string {
  return createHmac("sha256", secret).update(body).digest("hex");
}

/**
 * Compara em tempo constante (`timingSafeEqual`): o tempo da comparação não depende de
 * quantos caracteres batem, então um atacante não descobre a assinatura por tentativa.
 * Formato errado devolve `false` sem lançar, e quem chama responde o mesmo 401.
 */
export function verifySignature(body: Buffer, header: string | undefined, secret: string): boolean {
  if (!header || !SIGNATURE_FORMAT.test(header)) return false;
  const received = Buffer.from(header, "hex");
  const expected = createHmac("sha256", secret).update(body).digest();
  return received.length === expected.length && timingSafeEqual(received, expected);
}
