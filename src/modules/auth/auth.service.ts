/** Regras de cadastro e verificação de credenciais usadas nos dois canais. */
import { AppError } from "../../errors/app-error.js";
import type { AuthRepository, UserDto } from "./auth.repository.js";
import type { LoginInput, RegisterInput } from "./auth.schemas.js";
import { hashPassword, verifyPassword } from "./password.js";

export class AuthService {
  constructor(private readonly accounts: AuthRepository) {}

  async register({ name, email, password }: RegisterInput): Promise<UserDto> {
    return this.accounts.create({ name, email, passwordHash: await hashPassword(password) });
  }

  async login({ email, password }: LoginInput): Promise<UserDto> {
    const account = await this.accounts.findCredentials(email);
    const valid = await verifyPassword(password, account?.passwordHash);
    if (!account || !valid) {
      throw new AppError(401, "invalid_credentials", "E-mail ou senha inválidos.");
    }
    return { id: account.id, name: account.name, email: account.email };
  }

  findUser(id: string): Promise<UserDto | null> {
    return this.accounts.findById(id);
  }
}
