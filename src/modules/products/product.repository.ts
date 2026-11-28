/**
 * Acesso a dados de produtos. Único arquivo do módulo que fala com o Prisma.
 * Todas as consultas filtram `active: true`: produto inativo não existe para a loja.
 */
import type { Product } from "../../generated/prisma/client.js";
import type { PrismaClient } from "../../lib/prisma.js";

export type { Product };

export class ProductRepository {
  constructor(private readonly prisma: PrismaClient) {}

  listActive(): Promise<Product[]> {
    return this.prisma.product.findMany({ where: { active: true }, orderBy: { title: "asc" } });
  }

  findActiveById(id: string): Promise<Product | null> {
    return this.prisma.product.findFirst({ where: { id, active: true } });
  }

  findActiveBySlug(slug: string): Promise<Product | null> {
    return this.prisma.product.findFirst({ where: { slug, active: true } });
  }
}
