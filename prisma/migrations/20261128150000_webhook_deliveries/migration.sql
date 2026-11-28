-- Auditoria de webhooks: uma linha por tentativa de entrega, sem tocar em payments e payment_events.
BEGIN;

-- CreateEnum
CREATE TYPE "WebhookDeliveryStatus" AS ENUM ('PROCESSED', 'IGNORED_DUPLICATE', 'IGNORED_INVALID_TRANSITION', 'REJECTED');

-- CreateTable
CREATE TABLE "webhook_deliveries" (
    "id" UUID NOT NULL,
    "event_id" TEXT NOT NULL,
    "payment_id" UUID,
    "signature_valid" BOOLEAN NOT NULL,
    "status" "WebhookDeliveryStatus" NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL,
    "processed_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "webhook_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "webhook_deliveries_payment_id_received_at_idx" ON "webhook_deliveries"("payment_id", "received_at");

-- CreateIndex
CREATE UNIQUE INDEX "webhook_deliveries_event_id_key" ON "webhook_deliveries"("event_id") WHERE (signature_valid = true AND status <> 'IGNORED_DUPLICATE');

-- AddForeignKey
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;


COMMIT;
