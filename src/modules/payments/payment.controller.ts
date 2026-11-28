/**
 * Controller de pagamentos: valida a entrada com Zod, chama o service e responde.
 * Nenhuma regra de negócio aqui. Erros (inclusive ZodError) seguem para o errorHandler.
 */
import type { RequestHandler } from "express";
import { authenticatedUser } from "../../middlewares/auth.js";
import {
  cancelPaymentSchema,
  createPaymentSchema,
  paymentIdParamsSchema,
  paymentListQuerySchema,
  simulatePaymentSchema,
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

  /** POST /payments/:id/refresh — 200 com o pagamento, mudando ou não o status. */
  const refresh: RequestHandler = async (req, res) => {
    const { id } = paymentIdParamsSchema.parse(req.params);
    const { payment } = await service.refreshPayment(id, authenticatedUser(res).id);
    res.json(payment);
  };

  /** POST /payments/:id/cancel — corpo `{ reason? }`. */
  const cancel: RequestHandler = async (req, res) => {
    const { id } = paymentIdParamsSchema.parse(req.params);
    const { reason } = cancelPaymentSchema.parse(req.body ?? {});
    res.json(await service.cancelPayment(id, authenticatedUser(res).id, reason));
  };

  /** POST /dev/payments/:id/simulate — só existe com ENABLE_SIMULATOR=true. */
  const simulate: RequestHandler = async (req, res) => {
    const { id } = paymentIdParamsSchema.parse(req.params);
    const { status } = simulatePaymentSchema.parse(req.body);
    res.json(await service.simulatePayment(id, authenticatedUser(res).id, status));
  };

  return { cancel, create, index, refresh, show, simulate };
}
