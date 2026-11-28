/**
 * Envia um webhook assinado para a aplicação LOCAL, para demonstrar o fluxo de notificação.
 *
 * O gateway de staging não entrega webhooks (docs/gateway/juntosefaz.md), então este
 * script faz o papel dele: monta o corpo, assina com HMAC SHA-256 e envia.
 *
 * Uso:
 *   npm run webhook:send -- <paymentId> <status> [eventId]
 *   npm run webhook:send -- 8ebd9bc0-ab20-4dc1-a5bb-4e64659eaccf approved evt_demo_001
 *
 * - <status>: pending, approved, declined, failed, cancelled, expired ou refunded.
 * - [eventId]: opcional. Sem ele, a aplicação usa a impressão do corpo como chave; repetir
 *   o mesmo comando mostra a idempotência (`ignored_duplicate`).
 * - APP_URL (padrão http://localhost:3000) define para onde enviar.
 *
 * Segurança: assina com o WEBHOOK_SECRET do ambiente local (o mesmo do servidor que está
 * rodando). O segredo e a assinatura NUNCA são impressos. O script não lê nem usa o
 * token do gateway e só aceita enviar para localhost.
 */
import { createHmac } from "node:crypto";
import { existsSync } from "node:fs";

const STATUSES = ["pending", "approved", "declined", "failed", "cancelled", "expired", "refunded"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

if (existsSync(".env")) process.loadEnvFile(".env");

const [paymentId, status, eventId] = process.argv.slice(2);
if (!paymentId || !UUID.test(paymentId) || !status || !STATUSES.includes(status)) {
  fail(
    "Uso: npm run webhook:send -- <paymentId> <status> [eventId]\n" +
      `Status aceitos: ${STATUSES.join(", ")}.`,
  );
}

const secret = process.env.WEBHOOK_SECRET;
if (!secret) fail("WEBHOOK_SECRET não está definido no ambiente (veja .env.example).");

const target = new URL(
  "/api/v1/webhooks/juntosefaz",
  process.env.APP_URL ?? "http://localhost:3000",
);
if (!["localhost", "127.0.0.1", "[::1]"].includes(target.hostname)) {
  fail("Por segurança, este script só envia para a aplicação local (localhost).");
}

const body = JSON.stringify({ ...(eventId && { eventId }), reference: paymentId, status });
const signature = createHmac("sha256", secret).update(body).digest("hex");

const response = await fetch(target, {
  method: "POST",
  headers: { "Content-Type": "application/json", "x-signature": signature },
  body,
}).catch(() => fail(`Não foi possível conectar em ${target.origin}. A aplicação está rodando?`));

const text = await response.text();
process.stdout.write(`Enviado para ${target.href}\nCorpo: ${body}\n`);
process.stdout.write(`Resposta: HTTP ${response.status} ${text}\n`);
// exitCode em vez de process.exit(): no Windows, sair à força logo após um fetch derruba o libuv.
process.exitCode = response.ok ? 0 : 1;
