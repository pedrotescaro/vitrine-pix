/**
 * Controller de produtos: só traduz HTTP ↔ service. Nenhuma regra de negócio aqui.
 */
import type { RequestHandler } from "express";
import { productSearchQuerySchema } from "./product.schemas.js";
import type { ProductService } from "./product.service.js";

export function createProductController(service: ProductService) {
  /** GET /api/v1/products?q= — busca opcional por título ou descrição. */
  const list: RequestHandler = async (req, res) => {
    const { q } = productSearchQuerySchema.parse(req.query);
    res.json({ data: await service.listActive(q) });
  };

  return { list };
}
