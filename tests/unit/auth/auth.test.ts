/** Exercita validação e tratamento de credenciais sem banco ou rede. */
import { Writable } from "node:stream";
import bcrypt from "bcrypt";
import { pino } from "pino";
import { describe, expect, it, vi } from "vitest";
import { REDACTED_PATHS } from "../../../src/lib/logger.js";

const validRegistration = {
  name: "  Ana Rosa ",
  email: "  ANA@EXAMPLE.TEST ",
  password: "SenhaFicticia123",
};

describe("validação de conta", () => {
  it("valida nome e e-mail e normaliza somente os campos de identidade", async () => {
    const { registerSchema } = await import("../../../src/modules/auth/auth.schemas.js");
    const password = ` ${validRegistration.password} `;
    expect(registerSchema.parse({ ...validRegistration, password })).toEqual({
      name: "Ana Rosa",
      email: "ana@example.test",
      password,
    });
    expect(registerSchema.safeParse({ ...validRegistration, name: "A" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...validRegistration, email: "ana@" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...validRegistration, name: "A".repeat(101) }).success).toBe(
      false,
    );
    expect(
      registerSchema.safeParse({ ...validRegistration, email: `${"a".repeat(242)}@example.test` })
        .success,
    ).toBe(false);
  });

  it("exige oito caracteres, letra, dígito e no máximo 72 bytes no cadastro", async () => {
    const { registerSchema } = await import("../../../src/modules/auth/auth.schemas.js");
    for (const password of ["12345678", "abcdefgh", "ab12345", "🚀🚀🚀A1", `1${"á".repeat(36)}`]) {
      expect(registerSchema.safeParse({ ...validRegistration, password }).success).toBe(false);
    }
    expect(
      registerSchema.safeParse({ ...validRegistration, password: `A1${"á".repeat(35)}` }).success,
    ).toBe(true);
  });

  it("aceita tentativa de login curta e rejeita senha vazia ou acima do limite de bcrypt", async () => {
    const { loginSchema } = await import("../../../src/modules/auth/auth.schemas.js");
    expect(loginSchema.parse({ email: " ANA@EXAMPLE.TEST ", password: " x " })).toEqual({
      email: "ana@example.test",
      password: " x ",
    });
    for (const password of ["", "á".repeat(37)]) {
      expect(loginSchema.safeParse({ email: "ana@example.test", password }).success).toBe(false);
    }
  });
});

it("gera hash bcrypt com custo 12 e compara também quando a conta inexiste", async () => {
  const { hashPassword, verifyPassword } = await import("../../../src/modules/auth/password.js");
  const hash = await hashPassword(validRegistration.password);
  expect(bcrypt.getRounds(hash)).toBe(12);
  expect(await verifyPassword(validRegistration.password, hash)).toBe(true);
  expect(await verifyPassword("senha diferente", hash)).toBe(false);

  const compare = vi.spyOn(bcrypt, "compare");
  try {
    expect(await verifyPassword(validRegistration.password)).toBe(false);
    const dummyHash = compare.mock.lastCall?.[1];
    expect(typeof dummyHash === "string" && bcrypt.getRounds(dummyHash)).toBe(12);
  } finally {
    compare.mockRestore();
  }
});

it("aceita somente retorno interno válido, inclusive após normalizar o caminho", async () => {
  const { safeReturnPath } = await import("../../../src/modules/auth/return-path.js");
  expect(safeReturnPath("/produtos/ebook?q=um%20dois&pagina=1")).toBe(
    "/produtos/ebook?q=um%20dois&pagina=1",
  );
  for (const value of [
    undefined,
    ["/"],
    "https://outro.example",
    "//outro.example",
    "/\\outro.example",
    "/%2foutro.example",
    "/a/%2e%2e//outro.example",
    "/a%0d%0a",
    "/%",
    "/a\t",
  ]) {
    expect(safeReturnPath(value)).toBeNull();
  }
});

it("redige senha e hash na raiz e nos objetos registrados pelo logger", () => {
  let output = "";
  const target = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      output += chunk.toString();
      callback();
    },
  });
  const logger = pino({ redact: { paths: REDACTED_PATHS, censor: "[REDACTED]" } }, target);
  logger.info({
    password: "secreta-raiz",
    passwordHash: "hash-raiz",
    user: { passwordHash: "hash-user" },
    req: { body: { password: "secreta-corpo" } },
  });
  expect(output.match(/\[REDACTED\]/g)).toHaveLength(4);
  expect(output).not.toMatch(/secreta-raiz|hash-raiz|hash-user|secreta-corpo/);
});
