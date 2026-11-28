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

export function createPagesRoutes(
  deps: PagesDependencies,
  csrf: CsrfProtection,
  paymentLimiter: RequestHandler,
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
    paymentLimiter,
    controller.purchase,
  );
  router.get("/pagamentos/:id", requirePageAuth, controller.showPayment);

  return router;
}
