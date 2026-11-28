import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildTestApp, createProduct } from "./helpers.js";

const app = buildTestApp();

describe("GET /api/v1/products", () => {
  it("lista só produtos ativos, ordenados por título, sem campos internos", async () => {
    await createProduct({ title: "Curso B" });
    await createProduct({ title: "Apostila A" });
    await createProduct({ title: "Inativo", active: false });

    const res = await request(app).get("/api/v1/products");

    expect(res.status).toBe(200);
    const titles = (res.body.data as { title: string }[]).map((product) => product.title);
    expect(titles).toEqual(["Apostila A", "Curso B"]);
    expect(Object.keys(res.body.data[0] as object).sort()).toEqual(
      ["description", "id", "imageUrl", "priceCents", "slug", "title"].sort(),
    );
  });

  it("busca por ?q= no título, sem diferenciar maiúsculas", async () => {
    await createProduct({ title: "E-book Node.js" });
    await createProduct({ title: "Curso de SQL" });

    const res = await request(app).get("/api/v1/products?q=NODE");

    expect(res.status).toBe(200);
    expect((res.body.data as { title: string }[]).map((product) => product.title)).toEqual([
      "E-book Node.js",
    ]);
  });

  it("busca maior que 80 caracteres é recusada com 400", async () => {
    const res = await request(app).get(`/api/v1/products?q=${"a".repeat(81)}`);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("validation_error");
  });

  it("lista vazia quando não há produtos", async () => {
    const res = await request(app).get("/api/v1/products");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: [] });
  });
});
