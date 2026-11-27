/**
 * GET /health: diz se a aplicação e o banco estão funcionando (spec FR-020).
 *
 * Usado pelo healthcheck do Docker, pela plataforma de deploy e pela CI.
 * Fica fora de /api/v1 porque é para infraestrutura, não para o produto.
 */
import { Router } from "express";

export interface HealthDependencies {
  /** Resolve se o banco responde; rejeita se não. Injetado para facilitar teste. */
  checkDatabase: () => Promise<void>;
}

export function createHealthRouter({ checkDatabase }: HealthDependencies): Router {
  const router = Router();

  router.get("/health", async (_req, res) => {
    const uptime = Math.round(process.uptime() * 10) / 10;

    try {
      await checkDatabase();
      res.json({ status: "ok", checks: { database: "ok" }, uptime });
    } catch {
      // O motivo da falha não vai na resposta (pode expor detalhes da infraestrutura).
      res.status(503).json({ status: "error", checks: { database: "down" }, uptime });
    }
  });

  return router;
}
