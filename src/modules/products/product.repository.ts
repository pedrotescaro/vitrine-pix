/**
 * Acesso a dados de produtos. Único arquivo do módulo que fala com o Prisma.
 * Todas as consultas filtram `active: true`: produto inativo não existe para a loja.
 */
import type { Product } from "../../generated/prisma/client.js";
import type { PrismaClient } from "../../lib/prisma.js";

export type { Product };

export class ProductRepository {
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Produtos ativos, ordenados por título. Com `search`, filtra por título ou descrição
   * sem diferenciar maiúsculas (ILIKE no PostgreSQL). O Prisma parametriza o termo:
   * não há risco de SQL injection.
   */
  listActive(search?: string): Promise<Product[]> {
    return this.prisma.product.findMany({
      where: {
        active: true,
        ...(search && {
          OR: [
            { title: { contains: search, mode: "insensitive" } },
            { description: { contains: search, mode: "insensitive" } },
          ],
        }),
      },
      orderBy: { title: "asc" },
    });
  }

  findActiveById(id: string): Promise<Product | null> {
    return this.prisma.product.findFirst({ where: { id, active: true } });
  }

  findActiveBySlug(slug: string): Promise<Product | null> {
    return this.prisma.product.findFirst({ where: { slug, active: true } });
  }
}
