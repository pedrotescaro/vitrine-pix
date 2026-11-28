/**
 * Rota do webhook, montada em /api/v1 ANTES do `express.json()` (ver raw-body.ts).
 * Não usa sessão nem CSRF: quem chama é o provedor, autenticado pela assinatura.
 */
import { Router } from "express";
import { requireJson } from "../../middlewares/auth.js";
import { rawJsonBody } from "../../middlewares/raw-body.js";
import { createWebhookController } from "./controller.js";
import type { WebhookService } from "./service.js";

export const WEBHOOK_PATH = "/webhooks/juntosefaz";

export function createWebhookRoutes(service: WebhookService): Router {
  const router = Router();
  const controller = createWebhookController(service);

  router.post(WEBHOOK_PATH, requireJson, rawJsonBody(), controller.receive);

  return router;
}
