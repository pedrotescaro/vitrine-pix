/**
 * Referência navegável da API (spec 003, US4).
 *
 * - `GET /openapi.yaml` serve o documento fonte (docs/openapi.yaml), revisável no PR.
 * - `GET /docs` serve o Swagger UI a partir do próprio pacote (sem CDN): funciona offline,
 *   no Docker e sem liberar outro domínio na CSP.
 *
 * O YAML é lido uma vez, na criação do app. "Try it out" fica só para GET, então a
 * documentação nunca dispara compra, cancelamento, simulação ou webhook por clique.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Router } from "express";
import swaggerUi from "swagger-ui-express";
import { parse } from "yaml";

/**
 * Caminho do contrato. Funciona em src/ (dev e testes) e em dist/src/ (produção):
 * o build copia docs/openapi.yaml para dist/docs/ (script build:assets).
 */
export const OPENAPI_FILE = fileURLToPath(new URL("../../../docs/openapi.yaml", import.meta.url));

export function createDocsRoutes(file = OPENAPI_FILE): Router {
  const source = readFileSync(file, "utf8");
  const document = parse(source) as swaggerUi.JsonObject;
  const options: swaggerUi.SwaggerUiOptions = {
    customSiteTitle: "Vitrine Pix · Referência da API",
    swaggerOptions: {
      supportedSubmitMethods: ["get"],
      // Não consulta o validador online do Swagger (evita chamada externa).
      validatorUrl: null,
      docExpansion: "list",
      // Campo de busca por tag: ajuda a localizar uma rota.
      filter: true,
    },
  };

  const router = Router();
  router.get("/openapi.yaml", (_req, res) => {
    res.type("application/yaml; charset=utf-8").send(source);
  });
  router.use("/docs", swaggerUi.serveFiles(document, options), swaggerUi.setup(document, options));
  return router;
}
