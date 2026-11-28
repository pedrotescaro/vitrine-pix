/**
 * Corpo do webhook (specs/003-webhook-reconciliacao/contracts/http-api.md) e chave de idempotência.
 * Só é lido DEPOIS que a assinatura foi aceita.
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import { PaymentStatus } from "../../generated/prisma/enums.js";

/** Status no formato do provedor → nosso enum. */
const STATUS_MAP = {
  pending: PaymentStatus.PENDING,
  approved: PaymentStatus.APPROVED,
  declined: PaymentStatus.DECLINED,
  failed: PaymentStatus.FAILED,
  cancelled: PaymentStatus.CANCELLED,
  expired: PaymentStatus.EXPIRED,
  refunded: PaymentStatus.REFUNDED,
} as const;

const webhookPayloadSchema = z.object({
  eventId: z.string().min(1).max(200).optional(),
  /** Nosso UUID do pagamento, enviado ao gateway como `reference` na criação. */
  reference: z.uuid(),
  status: z
    .enum(Object.keys(STATUS_MAP) as [keyof typeof STATUS_MAP])
    .transform((s) => STATUS_MAP[s]),
});

export type WebhookPayload = z.infer<typeof webhookPayloadSchema>;

export type ParsedWebhook =
  | { success: true; data: WebhookPayload }
  | { success: false; issues: { field: string; message: string }[] };

/** Converte os bytes em JSON e valida. Nunca lança: JSON quebrado vira falha de validação. */
export function parseWebhookPayload(body: Buffer): ParsedWebhook {
  let json: unknown;
  try {
    json = JSON.parse(body.toString("utf8"));
  } catch {
    return { success: false, issues: [{ field: "", message: "O corpo não é um JSON válido." }] };
  }
  const parsed = webhookPayloadSchema.safeParse(json);
  if (!parsed.success) {
    return {
      success: false,
      issues: parsed.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    };
  }
  return { success: true, data: parsed.data };
}

/** Impressão estável dos bytes: o mesmo corpo sempre gera a mesma chave. */
export function bodyFingerprint(body: Buffer): string {
  return `sha256:${createHash("sha256").update(body).digest("hex")}`;
}

/** Chave que identifica reenvios: o `eventId` do provedor ou, sem ele, a impressão do corpo. */
export function idempotencyKey(eventId: string | undefined, body: Buffer): string {
  return eventId ?? bodyFingerprint(body);
}
