/**
 * Validação da entrada de produtos.
 * - slug: página de detalhe (`/produtos/:slug`); formato em data-model.md (Product.slug).
 * - q: busca da vitrine e de `GET /api/v1/products?q=`.
 */
import { z } from "zod";

export const productSlugParamsSchema = z.object({
  slug: z
    .string()
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Produto inválido."),
});

/** Termo de busca: opcional, até 80 caracteres (o campo do HTML tem o mesmo limite). */
export const productSearchQuerySchema = z.object({
  q: z.string().trim().max(80, "A busca pode ter no máximo 80 caracteres.").optional(),
});
