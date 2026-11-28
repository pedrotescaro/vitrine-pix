/** Controller do webhook: só traduz HTTP. A regra fica no WebhookService. */
import type { RequestHandler } from "express";
import { rawBodyOf } from "../../middlewares/raw-body.js";
import type { WebhookService } from "./service.js";
import { SIGNATURE_HEADER } from "./signature.js";

export function createWebhookController(service: WebhookService) {
  const receive: RequestHandler = async (req, res) => {
    const status = await service.receive({
      body: rawBodyOf(req.body),
      signature: req.get(SIGNATURE_HEADER),
      receivedAt: new Date(),
    });
    res.json({ received: true, status: status.toLowerCase() });
  };

  return { receive };
}
