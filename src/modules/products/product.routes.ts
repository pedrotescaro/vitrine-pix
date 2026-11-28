/**
 * Rotas JSON de produtos, montadas em /api/v1 pelo app.ts.
 */
import { Router } from "express";
import { createProductController } from "./product.controller.js";
import type { ProductService } from "./product.service.js";

export function createProductRoutes(service: ProductService): Router {
  const router = Router();
  const controller = createProductController(service);

  router.get("/products", controller.list);

  return router;
}
