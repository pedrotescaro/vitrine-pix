/**
 * Validação da entrada da API de pagamentos (Zod).
 *
 * ⚠️ Nunca confie no front-end: o schema de criação NÃO tem campo de valor.
 * Se o navegador mandar `amount`, `amountCents` ou `status`, o Zod descarta
 * (por padrão, chaves desconhecidas são removidas). O preço vem do banco.
 *
 * Limites de specs/001-checkout-pix/data-model.md (Payment.customerName, Payment.customerEmail).
 */
import { z } from "zod";

export const createPaymentSchema = z.object({
  productId: z.uuid("Produto inválido."),
  customerName: z
    .string("Informe seu nome.")
    .trim()
    .min(2, "O nome precisa ter pelo menos 2 caracteres.")
    .max(100, "O nome pode ter no máximo 100 caracteres."),
  customerEmail: z
    .string("Informe seu e-mail.")
    .trim()
    .toLowerCase()
    .max(254, "O e-mail pode ter no máximo 254 caracteres.")
    .pipe(z.email("E-mail inválido.")),
});

export type CreatePaymentInput = z.infer<typeof createPaymentSchema>;

/** `:id` da rota: precisa ser uuid (evita consulta inútil ao banco com lixo). */
export const paymentIdParamsSchema = z.object({
  id: z.uuid("Identificador de pagamento inválido."),
});

/** Query do histórico. Aceita o formato textual do Express e aplica página 1 por padrão. */
export const paymentListQuerySchema = z.object({
  page: z.preprocess((value) => {
    if (value === undefined) return 1;
    if (typeof value === "string" && /^\d+$/.test(value)) return Number(value);
    return value;
  }, z.number().int("A página precisa ser inteira.").positive("A página precisa ser positiva.").safe()),
});
