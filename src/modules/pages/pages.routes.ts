/**
 * Rotas das páginas HTML (em português, porque aparecem para o comprador na barra de endereço).
 * O rate limit da compra é aplicado no app.ts, junto com o da API.
 */
import { Router, type RequestHandler } from "express";
import { requirePageAuth } from "../../middlewares/auth.js";
import type { CsrfProtection } from "../../middlewares/csrf.js";
import { loginPath } from "../auth/return-path.js";
import { productSlugParamsSchema } from "../products/product.schemas.js";
import { createPagesController, type PagesDependencies } from "./pages.controller.js";

export interface PageLimiters {
  /** O mesmo contador de compras da API. */
  purchase: RequestHandler;
  /** O mesmo limite de "Atualizar status" da API (conta + pagamento, 10 s). */
  refresh: RequestHandler;
}

export function createPagesRoutes(
  deps: PagesDependencies,
  csrf: CsrfProtection,
  limiters: PageLimiters,
): Router {
  const router = Router();
  const controller = createPagesController(deps);

  const requirePurchaseAuth: RequestHandler = (req, res, next) => {
    if (res.locals.currentUser) {
      next();
      return;
    }
    const parsed = productSlugParamsSchema.safeParse(req.params);
    const returnPath = parsed.success ? `/produtos/${parsed.data.slug}` : null;
    res.redirect(303, loginPath(returnPath));
  };

  router.get("/", controller.home);
  router.get("/minhas-compras", requirePageAuth, controller.purchaseHistory);
  router.get("/produtos/:slug", controller.showProduct);
  router.post(
    "/produtos/:slug/comprar",
    requirePurchaseAuth,
    csrf.protect,
    limiters.purchase,
    controller.purchase,
  );
  router.get("/pagamentos/:id", requirePageAuth, controller.showPayment);
  // Ações do pagamento: sessão → CSRF → (limite) → controller → 303 para o detalhe.
  router.post(
    "/pagamentos/:id/atualizar",
    requirePageAuth,
    csrf.protect,
    limiters.refresh,
    controller.refreshPayment,
  );
  router.post("/pagamentos/:id/cancelar", requirePageAuth, csrf.protect, controller.cancelPayment);
  if (deps.enableSimulator) {
    router.post(
      "/pagamentos/:id/simular",
      requirePageAuth,
      csrf.protect,
      controller.simulatePayment,
    );
  }

  return router;
}
