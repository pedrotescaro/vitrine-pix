/**
 * Rotas JSON de pagamentos, montadas em /api/v1 pelo app.ts.
 */
import { Router, type RequestHandler } from "express";
import { requireApiAuth, requireJson } from "../../middlewares/auth.js";
import { createPaymentController } from "./payment.controller.js";
import type { PaymentService } from "./payment.service.js";

export function createPaymentRoutes(
  service: PaymentService,
  paymentLimiter: RequestHandler,
): Router {
  const router = Router();
  const controller = createPaymentController(service);

  router.post("/payments", requireApiAuth, requireJson, paymentLimiter, controller.create);
  router.get("/payments", requireApiAuth, controller.index);
  router.get("/payments/:id", requireApiAuth, controller.show);

  return router;
}
