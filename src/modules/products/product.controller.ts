/**
 * Controller de produtos: só traduz HTTP ↔ service. Nenhuma regra de negócio aqui.
 */
import type { RequestHandler } from "express";
import type { ProductService } from "./product.service.js";

export function createProductController(service: ProductService) {
  const list: RequestHandler = async (_req, res) => {
    res.json({ data: await service.listActive() });
  };

  return { list };
}
