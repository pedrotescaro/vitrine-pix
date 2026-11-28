import { describe, expect, it } from "vitest";
import {
  createPaymentSchema,
  paymentIdParamsSchema,
  paymentListQuerySchema,
} from "../../../src/modules/payments/payment.schemas.js";

const valid = {
  productId: "3f1c2a9e-7b4d-4c1e-9a2f-1d2e3f4a5b6c",
  customerName: "Fulano de Tal",
  customerEmail: "fulano@exemplo.com",
};

describe("createPaymentSchema", () => {
  it("aceita dados válidos", () => {
    expect(createPaymentSchema.parse(valid)).toEqual(valid);
  });

  it("remove espaços das pontas e deixa o e-mail em minúsculas", () => {
    const parsed = createPaymentSchema.parse({
      ...valid,
      customerName: "  Fulano de Tal  ",
      customerEmail: "  FULANO@Exemplo.COM ",
    });

    expect(parsed.customerName).toBe("Fulano de Tal");
    expect(parsed.customerEmail).toBe("fulano@exemplo.com");
  });

  it("descarta qualquer valor enviado pelo cliente (o preço vem do banco)", () => {
    const parsed = createPaymentSchema.parse({
      ...valid,
      amount: 0.01,
      amountCents: 1,
      status: "APPROVED",
    });

    expect(parsed).toEqual(valid);
    expect(parsed).not.toHaveProperty("amount");
    expect(parsed).not.toHaveProperty("amountCents");
    expect(parsed).not.toHaveProperty("status");
  });

  it.each([
    ["nome curto demais", { customerName: "A" }, "customerName"],
    ["nome só com espaços", { customerName: "   " }, "customerName"],
    ["nome longo demais", { customerName: "a".repeat(101) }, "customerName"],
    ["e-mail inválido", { customerEmail: "nao-e-email" }, "customerEmail"],
    ["e-mail longo demais", { customerEmail: `${"a".repeat(250)}@x.com` }, "customerEmail"],
    ["productId que não é uuid", { productId: "123" }, "productId"],
    ["productId ausente", { productId: undefined }, "productId"],
  ])("recusa %s", (_label, override, field) => {
    const result = createPaymentSchema.safeParse({ ...valid, ...override });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join("."))).toContain(field);
  });

  it("aceita os limites exatos (2 e 100 caracteres no nome, 254 no e-mail)", () => {
    const email254 = `${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(61)}`;
    expect(email254).toHaveLength(254);

    expect(createPaymentSchema.safeParse({ ...valid, customerName: "Al" }).success).toBe(true);
    expect(createPaymentSchema.safeParse({ ...valid, customerName: "a".repeat(100) }).success).toBe(
      true,
    );
    expect(createPaymentSchema.safeParse({ ...valid, customerEmail: email254 }).success).toBe(true);
  });
});

describe("paymentIdParamsSchema", () => {
  it("aceita uuid", () => {
    expect(paymentIdParamsSchema.parse({ id: valid.productId })).toEqual({ id: valid.productId });
  });

  it.each(["123", "abc", "../etc"])("recusa %s", (id) => {
    expect(paymentIdParamsSchema.safeParse({ id }).success).toBe(false);
  });
});

describe("paymentListQuerySchema", () => {
  it.each([
    [{}, 1],
    [{ page: "1" }, 1],
    [{ page: "42" }, 42],
  ])("normaliza %j para a página %i", (query, page) => {
    expect(paymentListQuerySchema.parse(query)).toEqual({ page });
  });

  it.each([{ page: "0" }, { page: "-1" }, { page: "1.5" }, { page: "abc" }, { page: ["1", "2"] }])(
    "recusa página inválida: %j",
    (query) => {
      expect(paymentListQuerySchema.safeParse(query).success).toBe(false);
    },
  );
});
