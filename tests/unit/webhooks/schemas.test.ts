import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  bodyFingerprint,
  idempotencyKey,
  parseWebhookPayload,
} from "../../../src/modules/webhooks/schemas.js";

const REFERENCE = "8ebd9bc0-ab20-4dc1-a5bb-4e64659eaccf";
const raw = (value: unknown) => Buffer.from(JSON.stringify(value));

describe("parseWebhookPayload", () => {
  it("aceita o contrato e traduz o status para o nosso enum", () => {
    const result = parseWebhookPayload(
      raw({ eventId: "evt_demo_001", reference: REFERENCE, status: "approved" }),
    );

    expect(result).toEqual({
      success: true,
      data: { eventId: "evt_demo_001", reference: REFERENCE, status: "APPROVED" },
    });
  });

  it.each(["pending", "approved", "declined", "failed", "cancelled", "expired", "refunded"])(
    "aceita o status %s",
    (status) => {
      expect(parseWebhookPayload(raw({ reference: REFERENCE, status })).success).toBe(true);
    },
  );

  it("eventId é opcional", () => {
    const result = parseWebhookPayload(raw({ reference: REFERENCE, status: "expired" }));
    expect(result.success && result.data.eventId).toBeUndefined();
  });

  it.each([
    ["JSON quebrado", Buffer.from("{")],
    ["corpo que não é objeto", raw(["approved"])],
    ["reference ausente", raw({ status: "approved" })],
    ["reference que não é UUID", raw({ reference: "abc", status: "approved" })],
    ["status desconhecido", raw({ reference: REFERENCE, status: "captured" })],
    ["status no nosso formato", raw({ reference: REFERENCE, status: "APPROVED" })],
    ["eventId vazio", raw({ eventId: "", reference: REFERENCE, status: "approved" })],
    [
      "eventId longo demais",
      raw({ eventId: "e".repeat(201), reference: REFERENCE, status: "approved" }),
    ],
  ])("recusa %s", (_case, body) => {
    const result = parseWebhookPayload(body);
    expect(result.success).toBe(false);
  });
});

describe("idempotencyKey", () => {
  it("usa o eventId quando ele existe", () => {
    expect(idempotencyKey("evt_1", Buffer.from("qualquer"))).toBe("evt_1");
  });

  it("sem eventId, usa a impressão estável dos bytes", () => {
    const body = raw({ reference: REFERENCE, status: "approved" });
    const expected = `sha256:${createHash("sha256").update(body).digest("hex")}`;

    expect(idempotencyKey(undefined, body)).toBe(expected);
    expect(idempotencyKey(undefined, Buffer.from(body))).toBe(expected);
    expect(bodyFingerprint(body)).toBe(expected);
  });

  it("corpos diferentes geram chaves diferentes", () => {
    expect(bodyFingerprint(raw({ a: 1 }))).not.toBe(bodyFingerprint(raw({ a: 2 })));
  });
});
