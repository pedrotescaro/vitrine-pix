/**
 * Rotas JSON de pagamentos, montadas em /api/v1 pelo app.ts.
 */
import { Router } from "express";
import { createPaymentController } from "./payment.controller.js";
import type { PaymentService } from "./payment.service.js";

export function createPaymentRoutes(service: PaymentService): Router {
  const router = Router();
  const controller = createPaymentController(service);

  router.post("/payments", controller.create);
  router.get("/payments/:id", controller.show);

  return router;
}
