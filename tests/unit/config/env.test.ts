import { describe, expect, it } from "vitest";
import { EnvValidationError, parseEnv } from "../../../src/config/env.js";

/** Config mínima válida para desenvolvimento. Cada teste altera só o que interessa. */
const validDevEnv = {
  NODE_ENV: "development",
  DATABASE_URL: "postgresql://app:app@localhost:5432/vitrine",
  SESSION_SECRET: "a".repeat(32),
  WEBHOOK_SECRET: "b".repeat(32),
};

describe("parseEnv", () => {
  it("aceita uma config válida e aplica os valores padrão", () => {
    const env = parseEnv(validDevEnv);

    expect(env.PORT).toBe(3000);
    expect(env.JUNTOSEFAZ_BASE_URL).toBe("https://www.juntosefaz.com.br/gateway/api/v1");
    expect(env.JUNTOSEFAZ_TIMEOUT_MS).toBe(8000);
    expect(env.JUNTOSEFAZ_TOKEN).toBe("");
    expect(env.ENABLE_SIMULATOR).toBe(false);
    expect(env.LOG_LEVEL).toBe("info");
  });

  it("converte texto em número e booleano", () => {
    const env = parseEnv({ ...validDevEnv, PORT: "8080", ENABLE_SIMULATOR: "true" });

    expect(env.PORT).toBe(8080);
    expect(env.ENABLE_SIMULATOR).toBe(true);
  });

  it("falha quando DATABASE_URL não existe e diz qual campo falta", () => {
    const { DATABASE_URL: _omitted, ...withoutDb } = validDevEnv;

    expect(() => parseEnv(withoutDb)).toThrow(EnvValidationError);
    expect(() => parseEnv(withoutDb)).toThrow(/DATABASE_URL/);
  });

  it("recusa DATABASE_URL que não seja PostgreSQL", () => {
    expect(() => parseEnv({ ...validDevEnv, DATABASE_URL: "mysql://localhost/db" })).toThrow(
      /DATABASE_URL/,
    );
  });

  it("exige segredos com pelo menos 32 caracteres", () => {
    expect(() => parseEnv({ ...validDevEnv, SESSION_SECRET: "curto" })).toThrow(/SESSION_SECRET/);
  });

  describe("em produção", () => {
    const validProdEnv = { ...validDevEnv, NODE_ENV: "production", JUNTOSEFAZ_TOKEN: "tok_123" };

    it("aceita uma config completa", () => {
      expect(() => parseEnv(validProdEnv)).not.toThrow();
    });

    it("exige JUNTOSEFAZ_TOKEN", () => {
      expect(() => parseEnv({ ...validProdEnv, JUNTOSEFAZ_TOKEN: "" })).toThrow(/JUNTOSEFAZ_TOKEN/);
    });

    it("recusa os segredos de exemplo do .env.example", () => {
      const placeholder = "troque-por-uma-string-longa-aleatoria";

      expect(() => parseEnv({ ...validProdEnv, SESSION_SECRET: placeholder })).toThrow(
        /SESSION_SECRET/,
      );
    });
  });

  it("nunca inclui o valor das variáveis na mensagem de erro", () => {
    const secretLookingValue = "postgres-senha-super-secreta";

    try {
      parseEnv({ ...validDevEnv, DATABASE_URL: secretLookingValue, SESSION_SECRET: "x" });
      expect.unreachable("deveria ter lançado erro");
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      expect((error as Error).message).not.toContain(secretLookingValue);
    }
  });
});
