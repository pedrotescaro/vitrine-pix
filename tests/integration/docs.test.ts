/**
 * Referência da API: /docs (Swagger UI local) e /openapi.yaml (documento fonte).
 * Confere acesso público, formato, segurança e que TODA rota registrada está documentada.
 */
import request from "supertest";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { buildTestApp } from "./helpers.js";

/** Apps com e sem o modo demonstração: a rota do simulador só existe no primeiro. */
const app = buildTestApp({ enableSimulator: true });

type Operation = {
  security?: Record<string, string[]>[];
  responses?: Record<string, { content?: Record<string, unknown> }>;
  requestBody?: unknown;
};
type OpenApi = {
  openapi: string;
  info: { title: string };
  paths: Record<string, Record<string, Operation>>;
  components: {
    schemas: Record<string, unknown>;
    responses?: Record<string, unknown>;
    requestBodies?: Record<string, unknown>;
    securitySchemes: Record<string, { type: string; in?: string; name?: string }>;
  };
};

/**
 * Todas as rotas que o app registra hoje (conferido em src/**\/*.routes.ts e app.ts).
 * Se uma rota nova for criada sem documentação, este teste falha.
 */
const REGISTERED_ROUTES = [
  "get /health",
  "get /docs",
  "get /openapi.yaml",
  "post /api/v1/auth/register",
  "post /api/v1/auth/login",
  "post /api/v1/auth/logout",
  "get /api/v1/auth/me",
  "get /api/v1/products",
  "post /api/v1/payments",
  "get /api/v1/payments",
  "get /api/v1/payments/{id}",
  "post /api/v1/payments/{id}/refresh",
  "post /api/v1/payments/{id}/cancel",
  "post /api/v1/dev/payments/{id}/simulate",
  "post /api/v1/webhooks/juntosefaz",
  "get /",
  "get /cadastro",
  "post /cadastro",
  "get /entrar",
  "post /entrar",
  "post /sair",
  "get /minhas-compras",
  "get /produtos/{slug}",
  "post /produtos/{slug}/comprar",
  "get /pagamentos/{id}",
  "post /pagamentos/{id}/atualizar",
  "post /pagamentos/{id}/cancelar",
  "post /pagamentos/{id}/simular",
];

const METHODS = ["get", "post", "put", "patch", "delete"];

async function loadDocument() {
  const res = await request(app).get("/openapi.yaml").expect(200);
  return { res, doc: parse(res.text) as OpenApi };
}

function operations(doc: OpenApi) {
  return Object.entries(doc.paths).flatMap(([path, item]) =>
    Object.entries(item)
      .filter(([method]) => METHODS.includes(method))
      .map(([method, operation]) => ({ key: `${method} ${path}`, method, path, operation })),
  );
}

describe("GET /openapi.yaml", () => {
  it("é público, YAML válido e OpenAPI 3.1", async () => {
    const { res, doc } = await loadDocument();

    expect(res.headers["content-type"]).toMatch(/^application\/yaml/);
    expect(res.headers["set-cookie"]).toBeUndefined();
    expect(doc.openapi).toBe("3.1.0");
    expect(doc.info.title).toContain("Vitrine Pix");
  });

  it("documenta 100% das rotas registradas e nenhuma rota inexistente", async () => {
    const { doc } = await loadDocument();
    const documented = operations(doc).map((op) => op.key);

    expect([...documented].sort()).toEqual([...REGISTERED_ROUTES].sort());
  });

  it("cada operação documentada existe de verdade no app", async () => {
    const { doc } = await loadDocument();

    for (const { method, path, key } of operations(doc)) {
      const url = path
        .replace("{id}", "8ebd9bc0-ab20-4dc1-a5bb-4e64659eaccf")
        .replace("{slug}", "produto-inexistente");
      const res = await request(app)
        [method as "get" | "post"](url)
        .set("Accept", "application/json")
        .set("Content-Type", "application/json")
        .send(method === "post" ? "{}" : undefined);
      // O 404 genérico do roteador ("not_found") significaria rota inexistente.
      expect(res.body?.error?.code, key).not.toBe("not_found");
    }
  });

  it("descreve sessão por cookie, CSRF e assinatura do webhook", async () => {
    const { doc } = await loadDocument();
    const schemes = doc.components.securitySchemes;

    expect(schemes.sessionCookie).toMatchObject({ type: "apiKey", in: "cookie", name: "vp.sid" });
    expect(schemes.webhookSignature).toMatchObject({
      type: "apiKey",
      in: "header",
      name: "x-signature",
    });
    const webhook = doc.paths["/api/v1/webhooks/juntosefaz"]!.post!;
    expect(webhook.security).toEqual([{ webhookSignature: [] }]);
    for (const path of ["/api/v1/payments/{id}/refresh", "/api/v1/payments/{id}/cancel"]) {
      expect(doc.paths[path]!.post!.security).toEqual([{ sessionCookie: [] }]);
    }
    expect(doc.paths["/pagamentos/{id}/cancelar"]!.post!.requestBody).toEqual({
      $ref: "#/components/requestBodies/CsrfForm",
    });
    expect(JSON.stringify(doc.components.requestBodies?.CsrfForm)).toContain("_csrf");
  });

  it("toda operação da API documenta o erro padronizado", async () => {
    const { doc } = await loadDocument();
    expect(doc.components.schemas.Error).toBeDefined();

    for (const { key, operation } of operations(doc).filter((op) => op.path.startsWith("/api/"))) {
      const errors = Object.entries(operation.responses ?? {}).filter(
        ([status]) => status >= "400",
      );
      expect(errors.length, key).toBeGreaterThan(0);
      for (const [, response] of errors) {
        // Respostas reutilizadas ficam em components.responses e são referenciadas por $ref.
        const ref = (response as { $ref?: string }).$ref?.replace("#/components/responses/", "");
        const resolved = ref ? doc.components.responses?.[ref] : response;
        expect(JSON.stringify(resolved), key).toContain("#/components/schemas/Error");
      }
    }
  });

  it("não contém credenciais reais", async () => {
    const { res } = await loadDocument();

    expect(res.text).not.toMatch(/gw_stg_|gw_live_|Bearer\s+[A-Za-z0-9._-]{12,}/);
    expect(res.text).not.toMatch(/troque-por|WEBHOOK_SECRET=|JUNTOSEFAZ_TOKEN=/);
    expect(res.text).not.toMatch(/@(gmail|hotmail|outlook)\.com/);
  });
});

describe("GET /docs", () => {
  it("abre a interface navegável sem sessão e sem CDN", async () => {
    const res = await request(app).get("/docs/").expect(200);

    expect(res.headers["content-type"]).toMatch(/text\/html/);
    expect(res.headers["set-cookie"]).toBeUndefined();
    expect(res.text).toContain("Vitrine Pix");
    expect(res.text).toContain('id="swagger-ui"');
    expect(res.text).not.toMatch(/https?:\/\/(unpkg|cdn|cdnjs|fonts)\./);
  });

  it("se adapta ao celular e declara o idioma da página", async () => {
    const res = await request(app).get("/docs/").expect(200);

    // Sem a meta viewport, o celular desenha a página com 980 px e reduz tudo.
    expect(res.text).toContain(
      '<meta name="viewport" content="width=device-width, initial-scale=1">',
    );
    expect(res.text).toContain('<html lang="pt-BR">');
  });

  it("serve os arquivos da interface localmente", async () => {
    await request(app).get("/docs/swagger-ui.css").expect(200);
    await request(app).get("/docs/swagger-ui-bundle.js").expect(200);
    const init = await request(app).get("/docs/swagger-ui-init.js").expect(200);

    // "Try it out" só para leitura (GET): nada de cobrança ou cancelamento por clique.
    expect(init.text).toMatch(/"supportedSubmitMethods":\s*\[\s*"get"\s*\]/);
    expect(init.text).not.toMatch(/gw_stg_|troque-por/);
  });

  it("mantém uma política de conteúdo restrita a recursos locais", async () => {
    const res = await request(app).get("/docs/").expect(200);
    const csp = String(res.headers["content-security-policy"]);

    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("/docs sem barra leva à interface", async () => {
    const res = await request(app).get("/docs");

    expect([200, 301, 302]).toContain(res.status);
  });
});
