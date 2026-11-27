import express from "express";
import { pino } from "pino";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AppError } from "../../../src/errors/app-error.js";
import { createErrorHandler } from "../../../src/middlewares/error-handler.js";
import { notFoundHandler } from "../../../src/middlewares/not-found.js";

/**
 * Monta um app mínimo com rotas que falham de jeitos diferentes,
 * para testar o tratador de erros isolado do resto da aplicação.
 */
function buildApp() {
  const app = express();
  app.use(express.json({ limit: "1kb" }));

  app.get("/app-error", () => {
    throw new AppError(409, "invalid_status_transition", "Transição não permitida.", [
      { from: "APPROVED", to: "PENDING" },
    ]);
  });

  app.get("/zod-error", () => {
    z.object({ email: z.email("E-mail inválido.") }).parse({ email: "nao-e-email" });
  });

  app.get("/unexpected", () => {
    throw new Error("detalhe interno que não pode vazar");
  });

  app.get("/async-error", async () => {
    await Promise.resolve();
    throw new AppError(404, "payment_not_found", "Pagamento não encontrado.");
  });

  app.post("/echo", (req, res) => {
    res.json(req.body);
  });

  app.use(notFoundHandler);
  app.use(createErrorHandler(pino({ level: "silent" })));
  return app;
}

describe("errorHandler", () => {
  const app = buildApp();

  it("usa status, código e detalhes de um AppError", async () => {
    const res = await request(app).get("/app-error");

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      error: {
        code: "invalid_status_transition",
        message: "Transição não permitida.",
        details: [{ from: "APPROVED", to: "PENDING" }],
      },
    });
  });

  it("converte ZodError em 400 validation_error com a lista de campos", async () => {
    const res = await request(app).get("/zod-error");

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("validation_error");
    expect(res.body.error.details).toEqual([{ field: "email", message: "E-mail inválido." }]);
  });

  it("captura erro lançado em handler async (Express 5)", async () => {
    const res = await request(app).get("/async-error");

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("payment_not_found");
  });

  it("responde 400 invalid_request para JSON malformado", async () => {
    const res = await request(app)
      .post("/echo")
      .set("Content-Type", "application/json")
      .send('{"quebrado":');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("invalid_request");
  });

  it("responde 413 payload_too_large para corpo acima do limite", async () => {
    const res = await request(app)
      .post("/echo")
      .send({ texto: "x".repeat(2048) });

    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe("payload_too_large");
  });

  it("esconde detalhes de erros inesperados atrás de 500 internal_error", async () => {
    const res = await request(app).get("/unexpected");

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("internal_error");
    expect(JSON.stringify(res.body)).not.toContain("detalhe interno");
    expect(JSON.stringify(res.body)).not.toContain("at ");
  });
});

describe("notFoundHandler", () => {
  it("responde 404 not_found no formato padrão", async () => {
    const res = await request(buildApp()).get("/rota-que-nao-existe");

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: { code: "not_found", message: "Recurso não encontrado.", details: [] },
    });
  });
});
