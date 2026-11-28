/** Acesso às contas. As leituras comuns selecionam apenas os campos públicos. */
import { Prisma } from "../../generated/prisma/client.js";
import { errors } from "../../errors/app-error.js";
import type { PrismaClient } from "../../lib/prisma.js";

const publicFields = { id: true, name: true, email: true } satisfies Prisma.UserSelect;
export type UserDto = Prisma.UserGetPayload<{ select: typeof publicFields }>;

export class AuthRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(data: { name: string; email: string; passwordHash: string }): Promise<UserDto> {
    try {
      return await this.prisma.user.create({ data, select: publicFields });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw errors.conflict("email_taken", "Já existe uma conta com este e-mail.");
      }
      throw error;
    }
  }

  findById(id: string): Promise<UserDto | null> {
    return this.prisma.user.findUnique({ where: { id }, select: publicFields });
  }

  findCredentials(email: string) {
    return this.prisma.user.findUnique({
      where: { email },
      select: { ...publicFields, passwordHash: true },
    });
  }
}
