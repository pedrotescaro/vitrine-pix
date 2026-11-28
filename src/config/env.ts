/**
 * Configuração da aplicação, validada com Zod na inicialização.
 *
 * Por que validar no boot? Se faltar uma variável, é melhor o processo nem subir
 * (com uma mensagem clara) do que quebrar no meio de uma compra (spec FR-022).
 *
 * Este módulo não lê `process.env` sozinho ao ser importado: quem chama `loadEnv()`
 * é o `server.ts`. Isso deixa `parseEnv` puro e fácil de testar.
 */
import { existsSync } from "node:fs";
import { z } from "zod";

/** Prefixo dos valores de exemplo do `.env.example`, que não podem ir para produção. */
const PLACEHOLDER_PREFIX = "troque";

const secret = (name: string) =>
  z
    .string({ error: `${name} é obrigatório.` })
    .min(32, `${name} precisa de pelo menos 32 caracteres.`);

export const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
    TRUST_PROXY_HOPS: z.coerce.number().int().nonnegative().default(0),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),

    DATABASE_URL: z
      .string({ error: "DATABASE_URL é obrigatório." })
      .regex(/^postgres(ql)?:\/\//, "DATABASE_URL precisa ser uma URL do PostgreSQL."),
    DATABASE_URL_TEST: z
      .string()
      .regex(/^postgres(ql)?:\/\//, "DATABASE_URL_TEST precisa ser uma URL do PostgreSQL.")
      .optional(),

    SESSION_SECRET: secret("SESSION_SECRET"),
    WEBHOOK_SECRET: secret("WEBHOOK_SECRET"),

    JUNTOSEFAZ_BASE_URL: z
      .url("JUNTOSEFAZ_BASE_URL precisa ser uma URL.")
      .default("https://www.juntosefaz.com.br/gateway/api/v1"),
    /** Pode ficar vazio fora de produção: o app sobe, mas não gera cobranças. */
    JUNTOSEFAZ_TOKEN: z.string().default(""),
    JUNTOSEFAZ_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30_000).default(8000),

    /** Liga o modo demonstração (simular aprovação/recusa). Ver docs/DECISIONS.md. */
    ENABLE_SIMULATOR: z.stringbool().default(false),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== "production") return;

    if (!env.JUNTOSEFAZ_TOKEN) {
      ctx.addIssue({
        code: "custom",
        path: ["JUNTOSEFAZ_TOKEN"],
        message: "JUNTOSEFAZ_TOKEN é obrigatório em produção.",
      });
    }

    for (const key of ["SESSION_SECRET", "WEBHOOK_SECRET"] as const) {
      if (env[key].startsWith(PLACEHOLDER_PREFIX)) {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: `${key} ainda está com o valor de exemplo do .env.example.`,
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

/**
 * Erro de configuração. A mensagem lista só o nome do campo e o problema,
 * nunca o valor (que pode ser uma senha ou token).
 */
export class EnvValidationError extends Error {
  constructor(readonly issues: { field: string; message: string }[]) {
    super(
      `Configuração inválida:\n${issues.map((issue) => `  - ${issue.field}: ${issue.message}`).join("\n")}`,
    );
    this.name = "EnvValidationError";
  }
}

/** Valida um objeto de variáveis de ambiente. Função pura: não lê arquivo nem `process.env`. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    throw new EnvValidationError(
      result.error.issues.map((issue) => ({
        field: issue.path.join(".") || "(raiz)",
        message: issue.message,
      })),
    );
  }

  return result.data;
}

/**
 * Lê o `.env` (se existir) e valida `process.env`.
 * No Docker não há `.env` dentro da imagem: as variáveis vêm do Compose.
 */
export function loadEnv(envFile = ".env"): Env {
  if (existsSync(envFile)) {
    process.loadEnvFile(envFile);
  }
  return parseEnv(process.env);
}
