/**
 * Corpo bruto (Buffer) só para a rota do webhook.
 *
 * A assinatura HMAC vale para os bytes exatos recebidos. Se o `express.json()` global
 * lesse o corpo antes, perderíamos esses bytes (espaços, ordem e escapes mudam ao
 * reconverter o objeto). Por isso esta rota é montada ANTES do parser JSON.
 * Limite de 32 KB, o mesmo do restante da aplicação; acima disso, 413.
 */
import express, { type RequestHandler } from "express";

export function rawJsonBody(limit = "32kb"): RequestHandler {
  return express.raw({ type: "application/json", limit });
}

/** Lê o corpo como Buffer; qualquer outra coisa vira corpo vazio (e falha na assinatura). */
export function rawBodyOf(body: unknown): Buffer {
  return Buffer.isBuffer(body) ? body : Buffer.alloc(0);
}
