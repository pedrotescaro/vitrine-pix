/** Validação compartilhada pelos formulários e pela API de contas. */
import { z } from "zod";

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

const emailSchema = z
  .string("Informe seu e-mail.")
  .transform(normalizeEmail)
  .pipe(z.email("E-mail inválido.").max(254, "O e-mail pode ter no máximo 254 caracteres."));

const passwordSchema = z
  .string("Informe sua senha.")
  .min(1, "Informe sua senha.")
  .refine(
    (password) => Buffer.byteLength(password, "utf8") <= 72,
    "A senha pode ter no máximo 72 bytes.",
  );

export const registerSchema = z.object({
  name: z
    .string("Informe seu nome.")
    .trim()
    .min(2, "O nome precisa ter pelo menos 2 caracteres.")
    .max(100, "O nome pode ter no máximo 100 caracteres."),
  email: emailSchema,
  password: passwordSchema.refine(
    (value) => [...value].length >= 8 && /\p{L}/u.test(value) && /[0-9]/.test(value),
    "Use pelo menos 8 caracteres, com uma letra e um número.",
  ),
});

export const loginSchema = z.object({ email: emailSchema, password: passwordSchema });
export const logoutSchema = z.strictObject({});
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
