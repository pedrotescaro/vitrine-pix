/**
 * Validação da entrada de produtos. Usado pela página de detalhe (`/produtos/:slug`) na Fase 3.
 * Formato do slug em data-model.md (Product.slug): minúsculas, números e hífen.
 */
import { z } from "zod";

export const productSlugParamsSchema = z.object({
  slug: z
    .string()
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Produto inválido."),
});
