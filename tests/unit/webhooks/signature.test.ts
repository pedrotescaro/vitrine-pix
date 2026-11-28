import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { computeSignature, verifySignature } from "../../../src/modules/webhooks/signature.js";

const SECRET = "segredo-ficticio-do-webhook-com-32-caracteres";
const body = Buffer.from(
  '{"reference":"8ebd9bc0-ab20-4dc1-a5bb-4e64659eaccf","status":"approved"}',
);
const valid = createHmac("sha256", SECRET).update(body).digest("hex");

describe("computeSignature", () => {
  it("gera o HMAC SHA-256 hexadecimal dos bytes brutos", () => {
    expect(computeSignature(body, SECRET)).toBe(valid);
    expect(valid).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("verifySignature", () => {
  it("aceita a assinatura correta, inclusive em maiúsculas", () => {
    expect(verifySignature(body, valid, SECRET)).toBe(true);
    expect(verifySignature(body, valid.toUpperCase(), SECRET)).toBe(true);
  });

  it("recusa um byte diferente no corpo", () => {
    const changed = Buffer.from(body.toString().replace("approved", "approvee"));
    expect(verifySignature(changed, valid, SECRET)).toBe(false);
  });

  it("recusa o mesmo JSON com espaços diferentes (assinatura vale para os bytes)", () => {
    const reformatted = Buffer.from(JSON.stringify(JSON.parse(body.toString()), null, 2));
    expect(verifySignature(reformatted, valid, SECRET)).toBe(false);
  });

  it("recusa segredo diferente", () => {
    expect(verifySignature(body, valid, `${SECRET}x`)).toBe(false);
  });

  it.each([
    ["ausente", undefined],
    ["vazia", ""],
    ["curta", valid.slice(0, 63)],
    ["longa", `${valid}0`],
    ["com caractere não hexadecimal", `${valid.slice(0, 63)}z`],
    ["com prefixo", `sha256=${valid}`],
    ["com espaços", ` ${valid} `],
  ])("recusa assinatura %s sem lançar erro", (_case, header) => {
    expect(verifySignature(body, header, SECRET)).toBe(false);
  });
});
