/**
 * Rotas JSON de pagamentos, montadas em /api/v1 pelo app.ts.
 *
 * Ordem das guardas: sessão → JSON → limite → controller. Assim um pedido sem sessão ou
 * sem JSON não gasta cota e nunca chega ao gateway.
 */
import { Router, type RequestHandler } from "express";
import { requireApiAuth, requireJson } from "../../middlewares/auth.js";
import { createPaymentController } from "./payment.controller.js";
import type { PaymentService } from "./payment.service.js";

export interface PaymentRouteLimiters {
  /** Compra: 10 por minuto por IP, compartilhado com a página. */
  purchase: RequestHandler;
  /** Atualizar status: 1 a cada 10 s por conta e pagamento, compartilhado com a página. */
  refresh: RequestHandler;
}

export function createPaymentRoutes(
  service: PaymentService,
  limiters: PaymentRouteLimiters,
  options: { enableSimulator: boolean },
): Router {
  const router = Router();
  const controller = createPaymentController(service);

  router.post("/payments", requireApiAuth, requireJson, limiters.purchase, controller.create);
  router.get("/payments", requireApiAuth, controller.index);
  router.get("/payments/:id", requireApiAuth, controller.show);
  router.post(
    "/payments/:id/refresh",
    requireApiAuth,
    requireJson,
    limiters.refresh,
    controller.refresh,
  );
  router.post("/payments/:id/cancel", requireApiAuth, requireJson, controller.cancel);

  // Modo demonstração: com a flag desligada a rota nem é registrada (404 do roteador).
  // Mais seguro do que uma rota que existe e só confere a flag depois.
  if (options.enableSimulator) {
    router.post("/dev/payments/:id/simulate", requireApiAuth, requireJson, controller.simulate);
  }

  return router;
}
