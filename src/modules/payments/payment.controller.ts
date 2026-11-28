/**
 * Controller de pagamentos: valida a entrada com Zod, chama o service e responde.
 * Nenhuma regra de negócio aqui. Erros (inclusive ZodError) seguem para o errorHandler.
 */
import type { RequestHandler } from "express";
import { authenticatedUser } from "../../middlewares/auth.js";
import {
  createPaymentSchema,
  paymentIdParamsSchema,
  paymentListQuerySchema,
} from "./payment.schemas.js";
import type { PaymentService } from "./payment.service.js";

export function createPaymentController(service: PaymentService) {
  const create: RequestHandler = async (req, res) => {
    const input = createPaymentSchema.parse(req.body);
    const payment = await service.createPayment(input, authenticatedUser(res).id);
    res.status(201).json(payment);
  };

  const show: RequestHandler = async (req, res) => {
    const { id } = paymentIdParamsSchema.parse(req.params);
    res.json(await service.getPayment(id, authenticatedUser(res).id));
  };

  const index: RequestHandler = async (req, res) => {
    const { page } = paymentListQuerySchema.parse(req.query);
    res.json(await service.listPayments(authenticatedUser(res).id, page));
  };

  return { create, index, show };
}
