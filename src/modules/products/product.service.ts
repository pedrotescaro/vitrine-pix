/**
 * Regras de produtos: o que a loja mostra e como.
 * Converte o registro do banco em DTO, sem expor campos internos (`active`, `createdAt`).
 */
import { errors } from "../../errors/app-error.js";
import type { Product, ProductRepository } from "./product.repository.js";

/** Formato público de um produto (contracts/http-api.md). */
export interface ProductDto {
  id: string;
  slug: string;
  title: string;
  description: string;
  priceCents: number;
  /** Caminho da imagem de capa, ou null (as páginas mostram um placeholder). */
  imageUrl: string | null;
}

export function toProductDto(product: Product): ProductDto {
  return {
    id: product.id,
    slug: product.slug,
    title: product.title,
    description: product.description,
    priceCents: product.priceCents,
    imageUrl: product.imageUrl,
  };
}

export class ProductService {
  constructor(private readonly products: ProductRepository) {}

  /** Vitrine e API. `search` vazio ou só com espaços lista tudo. */
  async listActive(search?: string): Promise<ProductDto[]> {
    const term = search?.trim();
    return (await this.products.listActive(term || undefined)).map(toProductDto);
  }

  /** Para a página de detalhe (Fase 3). 404 se não existir ou estiver inativo. */
  async getActiveBySlug(slug: string): Promise<ProductDto> {
    const product = await this.products.findActiveBySlug(slug);
    if (!product) {
      throw errors.notFound("product_not_found", "Produto indisponível.");
    }
    return toProductDto(product);
  }
}
