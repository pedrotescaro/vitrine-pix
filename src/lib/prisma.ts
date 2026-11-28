/**
 * Cria o client do Prisma.
 *
 * No Prisma 7 a conexão é feita por um "driver adapter": aqui, o `@prisma/adapter-pg`,
 * que usa o driver `pg` do Node. Não há mais motor binário separado, o que deixa a
 * imagem Docker menor (specs/001-checkout-pix/research.md, R2).
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";

export type { PrismaClient };

export function createPrismaClient(databaseUrl: string): PrismaClient {
  const adapter = new PrismaPg({ connectionString: databaseUrl });
  return new PrismaClient({ adapter });
}
