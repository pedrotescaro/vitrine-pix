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
      ["description", "id", "priceCents", "slug", "title"].sort(),
    );
  });

  it("lista vazia quando não há produtos", async () => {
    const res = await request(app).get("/api/v1/products");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: [] });
  });
});
