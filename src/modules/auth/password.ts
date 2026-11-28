/** Concentra o uso de bcrypt e mantém o custo da comparação para e-mails desconhecidos. */
import bcrypt from "bcrypt";

const HASH_COST = 12;
// Hash calculado com o mesmo custo a partir de um valor fictício de teste.
const DUMMY_HASH = "$2b$12$VuH/Z4y4XqwabjpGQ8vN1eolCqwN6yALxnjyfZrYowIf15wfQtvdq";

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, HASH_COST);
}

export async function verifyPassword(password: string, hash?: string): Promise<boolean> {
  const matches = await bcrypt.compare(password, hash ?? DUMMY_HASH);
  return hash !== undefined && matches;
}
