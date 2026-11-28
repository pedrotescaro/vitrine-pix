/**
 * Smoke test contra o staging REAL da Juntos Se Faz (T053).
 *
 * - Só roda com `npm run test:smoke` e se JUNTOSEFAZ_TOKEN existir; senão é pulado.
 * - Não faz parte do `npm test` nem da CI: depende de rede e de um token pessoal.
 * - Nunca imprime o token.
 */
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { pino } from "pino";
import { describe, expect, it } from "vitest";
import { JuntosSeFazGateway } from "../../src/gateways/juntosefaz.gateway.js";

if (existsSync(".env")) process.loadEnvFile(".env");
const token = process.env.JUNTOSEFAZ_TOKEN ?? "";

describe.skipIf(!token)("staging real da Juntos Se Faz", () => {
  const gateway = new JuntosSeFazGateway({
    baseUrl: process.env.JUNTOSEFAZ_BASE_URL ?? "https://www.juntosefaz.com.br/gateway/api/v1",
    token,
    timeoutMs: 10_000,
    logger: pino({ level: "silent" }),
  });

  it("cria um pagamento Pix pendente com pix_code", async () => {
    const result = await gateway.createPayment({
      reference: randomUUID(),
      amountCents: 3990,
      currency: "BRL",
      method: "pix",
      customerName: "Smoke Test",
      customerEmail: "smoke@exemplo.com",
      description: "Smoke test Vitrine Pix",
    });

    expect(result.status).toBe("PENDING");
    expect(result.gatewayPaymentId).toMatch(/^payments_/);
    expect(result.pixCode).toContain("SIMULATED_PIX_NOT_PAYABLE_");
  });

  it("consulta um pagamento pelo id", async () => {
    await expect(gateway.getPayment("payments_smoke")).resolves.toMatchObject({
      gatewayPaymentId: "payments_smoke",
    });
  });

  // Feature 003: as ações que o "Cancelar" e o modo demonstração usam, pelo adapter real.
  it("cancela um pagamento (Cancelar pagamento)", async () => {
    await expect(gateway.cancelPayment("payments_smoke", "Smoke test")).resolves.toMatchObject({
      gatewayPaymentId: "payments_smoke",
      status: "CANCELLED",
    });
  });

  it.each(["APPROVED", "DECLINED", "EXPIRED"] as const)(
    "simula o resultado %s (modo demonstração)",
    async (outcome) => {
      await expect(gateway.simulate("payments_smoke", outcome)).resolves.toMatchObject({
        gatewayPaymentId: "payments_smoke",
        status: outcome,
      });
    },
  );
});
