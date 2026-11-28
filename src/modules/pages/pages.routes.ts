/**
 * Rotas das páginas HTML (em português, porque aparecem para o comprador na barra de endereço).
 * O rate limit da compra é aplicado no app.ts, junto com o da API.
 */
import { Router } from "express";
import { createPagesController, type PagesDependencies } from "./pages.controller.js";

export function createPagesRoutes(deps: PagesDependencies): Router {
  const router = Router();
  const controller = createPagesController(deps);

  router.get("/", controller.home);
  router.get("/produtos/:slug", controller.showProduct);
  router.post("/produtos/:slug/comprar", controller.purchase);
  router.get("/pagamentos/:id", controller.showPayment);

  return router;
}
