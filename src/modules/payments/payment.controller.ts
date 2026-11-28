/**
 * Controller de pagamentos: valida a entrada com Zod, chama o service e responde.
 * Nenhuma regra de negócio aqui. Erros (inclusive ZodError) seguem para o errorHandler.
 */
import type { RequestHandler } from "express";
import { createPaymentSchema, paymentIdParamsSchema } from "./payment.schemas.js";
import type { PaymentService } from "./payment.service.js";

export function createPaymentController(service: PaymentService) {
  const create: RequestHandler = async (req, res) => {
    const input = createPaymentSchema.parse(req.body);
    const payment = await service.createPayment(input);
    res.status(201).json(payment);
  };

  const show: RequestHandler = async (req, res) => {
    const { id } = paymentIdParamsSchema.parse(req.params);
    res.json(await service.getPayment(id));
  };

  return { create, show };
}
